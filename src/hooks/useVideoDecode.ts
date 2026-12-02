import { MP4Clip } from "@webav/av-cliper";
/**
 * opfs-tools：
 * - opfsFile(id)：定位 Origin Private File System 中的文件句柄
 * - write(id, stream)：把可读流持久化到 OPFS，供二次打开复用
 *
 * 使用别名 opfsFile，避免与「用户选择的 File 参数」同名混淆。
 */
import { file as opfsFile, write } from "opfs-tools";
import { getFileContentId } from "@/utils/contentHash";

/** 视频元信息，供后续时间轴 / 选区等模块使用 */
export interface VideoSource {
  id: string;
  url: string;
  name: string;
  format: string;
  duration: number;
  width: number;
  height: number;
}

/**
 * 确保 OPFS 中存在指定 contentId 的视频副本，并返回「始终来自 OPFS」的可读流。
 *
 * 设计要点（避免同一文件被多余整文件写入）：
 * 1. 若 OPFS 已有该 id：不再消费传入的 File stream，直接读 OPFS（跳过重复落盘）；
 * 2. 若 OPFS 没有：必须提供 stream，写入一次后，再从 OPFS 打开；
 * 3. 返回值统一为 OPFS stream，保证后续 MP4Clip 数据源一致，而不是有时 File、有时 OPFS。
 *
 * @param id 内容指纹 contentId（如 sha256:...），同时作为 OPFS 文件名
 * @param stream 仅在「首次落盘」时需要的数据源（通常来自 file.stream()）
 */
async function ensureOpfsVideoStream(
  id: string,
  stream?: ReadableStream<Uint8Array>,
) {
  const opfsTarget = opfsFile(id);
  const alreadyPersisted = await opfsTarget.exists();

  // 缓存命中：同内容已落盘，跳过整文件再写一遍
  if (alreadyPersisted) {
    const cachedStream = await opfsTarget.stream();
    if (!cachedStream) {
      throw new Error(`OPFS stream unavailable for existing id: ${id}`);
    }
    return cachedStream;
  }

  // 缓存未命中：没有可读入站流则无法创建本地副本
  if (!stream) {
    throw new Error(
      `OPFS miss for id: ${id}; a ReadableStream is required to persist the video`,
    );
  }

  // 首次持久化：把用户文件流写入 OPFS（此过程会消费 stream）
  await write(id, stream as ReadableStream<BufferSource>);

  // 写入完成后，一律从 OPFS 再打开，避免继续依赖可能已锁/已耗尽的原始 File stream
  const persistedStream = await opfsFile(id).stream();
  if (!persistedStream) {
    throw new Error(`OPFS stream unavailable after write for id: ${id}`);
  }
  return persistedStream;
}

/** 视频解码与缩略图缓存（模块单例，见文件底部 videoDecoder） */
class VideoDecoder {
  /** contentId → 已 ready 的 MP4Clip，避免同 id 重复创建解码器 */
  decoderMap = new Map<string, MP4Clip>();
  /** contentId → 缩略图列表缓存 */
  thumbnailsMap = new Map<
    string,
    {
      img: Blob;
      ts: number;
    }[]
  >();

  /**
   * 按 contentId 获取可抽帧的 MP4Clip。
   * - 内存命中：直接返回
   * - 否则：ensureOpfsVideoStream（可能跳过写入）→ new MP4Clip
   */
  async decode({
    id,
    stream,
  }: {
    id: string;
    stream?: ReadableStream<Uint8Array>;
  }) {
    try {
      if (this.decoderMap.has(id)) {
        return this.decoderMap.get(id);
      }

      // 统一经 OPFS 取流：有缓存则不写盘，无缓存则写一次
      const opfsStream = await ensureOpfsVideoStream(id, stream);
      // https://webav-tech.github.io/WebAV/_api/av-cliper/classes/MP4Clip.html#constructor
      const videoClip = new MP4Clip(opfsStream);
      await videoClip.ready;
      this.decoderMap.set(id, videoClip);
      return videoClip;
    } catch (error) {
      console.log(error);
      return null;
    }
  }

  async thumbnails(source: VideoSource) {
    if (this.thumbnailsMap.has(source.id)) {
      return this.thumbnailsMap.get(source.id);
    }
    // 不再传 File stream：依赖 OPFS / decoderMap，避免抽帧阶段再次触发整文件写入
    const clip = await this.decode({ id: source.id });
    if (!clip) {
      throw new Error("clip is not ready");
    }
    /**
     * 生成缩略图，默认每个关键帧生成一个 100px 宽度的缩略图。
     * https://webav-tech.github.io/WebAV/_api/av-cliper/classes/MP4Clip.html#thumbnails
     * type ThumbnailOpts = {
        start: number;
        end: number;
        step: number;
      };
     */
    const thumbnails = await clip.thumbnails(50, { step: 1e6 });
    console.log("🚀 ~ VideoDecoder ~ thumbnails ~ thumbnails:", thumbnails);

    this.thumbnailsMap.set(source.id, thumbnails);

    return thumbnails;
  }
}

export const videoDecoder = new VideoDecoder();

export function useVideoDecode() {
  const imgs = ref([]); // 展示页面图片数组
  /** 内容指纹计算进度，范围 0~1，供上传/校验 UI 使用 */
  const hashProgress = ref(0);
  /** 是否正在计算文件内容指纹 */
  const hashing = ref(false);

  /**
   * 处理用户本地选择的视频文件。
   * 顺序：流式 contentId → 按需写入 OPFS → 解码 → 抽缩略图。
   */
  const localFile = async (videoFile: File) => {
    /**
     * 流式计算全文件 SHA-256，得到稳定 contentId。
     * 不使用整文件 arrayBuffer，降低大视频内存峰值。
     */
    hashing.value = true;
    hashProgress.value = 0;
    let id: string;
    try {
      id = await getFileContentId(videoFile, {
        onProgress: (loaded, total) => {
          hashProgress.value = total > 0 ? loaded / total : 0;
        },
      });
    } finally {
      hashing.value = false;
    }

    /**
     * 落盘策略：
     * - OPFS 已有该 contentId：只解码，不再 videoFile.stream() 整文件写入；
     * - 否则：带上 stream 做首次持久化。
     */
    const alreadyInOpfs = await opfsFile(id).exists();
    const clip = await videoDecoder.decode(
      alreadyInOpfs
        ? { id }
        : { id, stream: videoFile.stream() },
    );
    if (!clip) {
      console.log("解析视频失败");
      return;
    }

    const thumbnails: any = await videoDecoder.thumbnails({
      id,
      url: URL.createObjectURL(videoFile),
      name: videoFile.name,
      format: videoFile.type,
      width: clip.meta.width,
      height: clip.meta.height,
      duration: Math.round(clip.meta.duration / 1e6),
    });
    imgs.value = thumbnails.map(({ img }: any) => {
      return URL.createObjectURL(img);
    });
  };

  return {
    imgs,
    localFile,
    hashing,
    hashProgress,
  };
}
