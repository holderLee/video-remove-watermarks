import { MP4Clip } from "@webav/av-cliper";
/**
 * opfs-tools：
 * - opfsFile(id)：定位 Origin Private File System 中的文件句柄
 * - write(id, stream)：把可读流持久化到 OPFS，供二次打开复用
 *
 * 使用别名 opfsFile，避免与「用户选择的 File 参数」同名混淆。
 */
import { file as opfsFile, write } from "opfs-tools";
import type { VideoTimelineFrame } from "@/types/upload";
import { getFileContentId } from "@/utils/contentHash";

/**
 * 视频元信息，供后续时间轴 / 选区等模块使用。
 * url 设为可选：仅在确实需要 <video>/预览地址时再创建 ObjectURL，避免无用 blob URL 泄漏。
 */
export interface VideoSource {
  id: string;
  url?: string;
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

/**
 * 批量释放 blob: ObjectURL。
 * 浏览器不会在数组被覆盖时自动回收这些 URL，必须显式 revoke，否则换片后内存持续上涨。
 */
function revokeObjectUrls(urls: string[]) {
  for (const url of urls) {
    if (url.startsWith("blob:")) {
      URL.revokeObjectURL(url);
    }
  }
}

/**
 * 时间轴缩略图固定间隔：1 秒一张（WebAV step 单位为微秒）。
 * 张数 ≈ 视频时长（秒）；过大体积 / 过长时长由上传页 UPLOAD_LIMITS 拦截。
 */
const THUMBNAIL_STEP_US = 1e6;

/** 缩略图导出宽度（像素），只影响单张清晰度/体积，不决定张数 */
const THUMBNAIL_WIDTH = 50;

/** 视频解码与缩略图缓存（模块单例，见文件底部 videoDecoder） */
class VideoDecoder {
  /** contentId → 已 ready 的 MP4Clip，避免同 id 重复创建解码器 */
  decoderMap = new Map<string, MP4Clip>();
  /** contentId → 缩略图列表缓存（持有 Blob，需随 dispose 移除以便 GC） */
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
     * 固定每秒一帧。
     * https://webav-tech.github.io/WebAV/_api/av-cliper/classes/MP4Clip.html#thumbnails
     */
    const thumbnails = await clip.thumbnails(THUMBNAIL_WIDTH, {
      step: THUMBNAIL_STEP_US,
    });
    console.log("🚀 ~ VideoDecoder ~ thumbnails ~ thumbnails:", {
      durationUs: clip.meta.duration,
      stepUs: THUMBNAIL_STEP_US,
      actualCount: thumbnails.length,
      thumbnails,
    });

    this.thumbnailsMap.set(source.id, thumbnails);

    return thumbnails;
  }

  /**
   * 释放指定 contentId 占用的内存缓存。
   * - 调用 MP4Clip.destroy() 释放解码相关资源
   * - 从 decoderMap / thumbnailsMap 移除引用，让 Blob 等可被 GC
   * - 不删除 OPFS 文件：磁盘副本仍可用于「同内容免重复写入」
   */
  dispose(id: string) {
    const clip = this.decoderMap.get(id);
    if (clip) {
      clip.destroy();
      this.decoderMap.delete(id);
    }
    this.thumbnailsMap.delete(id);
  }

  /**
   * 释放「除 keepId 以外」的全部内存缓存。
   * 策略：内存中默认只保留当前正在编辑的视频，避免多片切换后解码器与缩略图只增不减。
   */
  disposeExcept(keepId?: string) {
    for (const id of [...this.decoderMap.keys()]) {
      if (id !== keepId) {
        this.dispose(id);
      }
    }
    // thumbnailsMap 可能存在「仅有缩略图、尚无 decoder」的残留，一并清理
    for (const id of [...this.thumbnailsMap.keys()]) {
      if (id !== keepId) {
        this.thumbnailsMap.delete(id);
      }
    }
  }
}

export const videoDecoder = new VideoDecoder();

/**
 * 用 HTMLVideoElement 按固定秒间隔抓帧。
 * 与编辑页预览共用同一时间基，避免 WebAV CTS 与 video.currentTime 错位导致指针对不上画面。
 */
async function captureTimelineFrames(
  videoFile: File,
  stepSec = 1,
): Promise<VideoTimelineFrame[]> {
  const objectUrl = URL.createObjectURL(videoFile);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () =>
        reject(new Error("Failed to load video for timeline frames"));
    });

    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error("Invalid video duration");
    }

    const canvas = document.createElement("canvas");
    const width = THUMBNAIL_WIDTH;
    const height = Math.max(
      1,
      Math.round(width * ((video.videoHeight || 1) / (video.videoWidth || 1))),
    );
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas unavailable");
    }

    const seekTo = (time: number) =>
      new Promise<void>((resolve, reject) => {
        const onSeeked = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error("Seek failed while capturing frames"));
        };
        const cleanup = () => {
          video.removeEventListener("seeked", onSeeked);
          video.removeEventListener("error", onError);
        };
        video.addEventListener("seeked", onSeeked);
        video.addEventListener("error", onError);
        // 避开部分文件 duration 末端无法 seek 的问题
        video.currentTime = Math.min(time, Math.max(0, duration - 1e-3));
      });

    const toBlob = () =>
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.72);
      });

    const frames: VideoTimelineFrame[] = [];
    for (let t = 0; t < duration; t += stepSec) {
      const timeSec = Math.min(t, Math.max(0, duration - 1e-3));
      await seekTo(timeSec);
      ctx.drawImage(video, 0, 0, width, height);
      const blob = await toBlob();
      if (!blob) continue;
      frames.push({
        url: URL.createObjectURL(blob),
        timeSec,
      });
    }

    if (!frames.length) {
      throw new Error("No timeline frames captured");
    }
    return frames;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * 对单个本地视频：contentId → OPFS 预热 → 与预览同源的时间轴抽帧。
 * 返回的 frames[].url 由调用方负责 revoke。
 */
export async function extractVideoFrames(
  videoFile: File,
  options?: {
    onHashProgress?: (ratio: number) => void;
    signal?: AbortSignal;
  },
): Promise<{
  contentId: string;
  frames: VideoTimelineFrame[];
}> {
  const id = await getFileContentId(videoFile, {
    onProgress: (loaded, total) => {
      options?.onHashProgress?.(total > 0 ? loaded / total : 0);
    },
    signal: options?.signal,
  });

  // OPFS / decoder 预热，供后续处理复用；时间轴帧改走 HTML video 以保证与预览对齐
  const alreadyInOpfs = await opfsFile(id).exists();
  const clip = await videoDecoder.decode(
    alreadyInOpfs ? { id } : { id, stream: videoFile.stream() },
  );
  if (!clip) {
    throw new Error("Failed to decode video");
  }

  const frames = await captureTimelineFrames(videoFile, 1);
  return { contentId: id, frames };
}

export function useVideoDecode() {
  /** 页面展示用的缩略图 ObjectURL 列表（blob: 协议，必须成对 revoke） */
  const imgs = ref<string[]>([]);
  /** 当前已加载成功的内容指纹，用于换片时精确 dispose 旧资源 */
  const currentContentId = ref<string | null>(null);
  /** 内容指纹计算进度，范围 0~1，供上传/校验 UI 使用 */
  const hashProgress = ref(0);
  /** 是否正在计算文件内容指纹 */
  const hashing = ref(false);

  /**
   * 统一释放「预览层」资源：缩略图 ObjectURL +（可选）旧视频内存缓存。
   * 换文件前、组件卸载时应调用，避免 blob URL 与解码缓存泄漏。
   *
   * @param nextContentId 即将切换到的新 id；传入后会 dispose 其它 id，并保留该 id（若已在内存）
   */
  const resetPreviewResources = (nextContentId?: string) => {
    revokeObjectUrls(imgs.value);
    imgs.value = [];

    // 先清掉「不是下一片」的内存缓存；若未指定 next，则清空全部内存缓存
    videoDecoder.disposeExcept(nextContentId);

    if (!nextContentId) {
      currentContentId.value = null;
    }
  };

  /**
   * 处理用户本地选择的视频文件。
   * 顺序：释放旧预览 → 流式 contentId → 按需写入 OPFS → 解码 → 抽缩略图 → 创建新 ObjectURL。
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
     * 拿到新 id 后再释放旧预览：
     * - 旧 imgs 的 blob URL 全部 revoke
     * - 内存中只保留即将使用的 id（同片重导则可复用 decoderMap）
     * - OPFS 不在此处删除
     */
    resetPreviewResources(id);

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

    /**
     * 不再为 VideoSource 创建未使用的 File ObjectURL。
     * 缩略图展示所需的 blob URL 仅在写入 imgs 时创建，并在下次 reset 时 revoke。
     */
    const thumbnails = await videoDecoder.thumbnails({
      id,
      name: videoFile.name,
      format: videoFile.type,
      width: clip.meta.width,
      height: clip.meta.height,
      duration: Math.round(clip.meta.duration / 1e6),
    });

    const nextUrls =
      thumbnails?.map(({ img }) => URL.createObjectURL(img)) ?? [];
    imgs.value = nextUrls;
    currentContentId.value = id;
  };

  /**
   * 组件卸载时释放本 hook 持有的预览 URL，并清空非必要内存缓存。
   * 注意：单例 videoDecoder 可能被其它页面复用，这里按「当前 contentId」精确 dispose。
   */
  onBeforeUnmount(() => {
    revokeObjectUrls(imgs.value);
    imgs.value = [];
    if (currentContentId.value) {
      videoDecoder.dispose(currentContentId.value);
      currentContentId.value = null;
    }
  });

  return {
    imgs,
    localFile,
    hashing,
    hashProgress,
    currentContentId,
    resetPreviewResources,
  };
}
