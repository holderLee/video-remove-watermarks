import { MP4Clip } from "@webav/av-cliper";
import { file, write } from "opfs-tools";
import { getFileContentId } from "@/utils/contentHash";
// 视频信息来源
export interface VideoSource {
  id: string;
  url: string;
  name: string;
  format: string;
  duration: number;
  width: number;
  height: number;
}
async function writeFile(id: string, stream?: ReadableStream<Uint8Array>) {
  if (!stream) {
    // 没有数据流，尝试从opfs中获取
    stream = await file(id).stream();
    if (!stream) {
      throw new Error("stream is not ready");
    }
  }
  // 如果opfs中没有数据则存储
  if (!(await file(id).exists())) { //检测是否有同名
    await write(id, stream as ReadableStream<BufferSource>);
    stream = await file(id).stream();
  }
  return stream;
}
// 视频解码
class VideoDecoder {
  // 解码缓存
  decoderMap = new Map<string, MP4Clip>();
  // 缩略图缓存
  thumbnailsMap = new Map<string, {
    img: Blob;
    ts: number;
  }[]>();
  // 解码视频
  async decode({ id, stream }: { id: string; stream?: ReadableStream<Uint8Array>; }) {
    try {
      // 解码缓存中存在，直接返回
      if (this.decoderMap.has(id)) {
        return this.decoderMap.get(id);
      }
      stream = await writeFile(id, stream);
      // 创建视频剪辑，https://webav-tech.github.io/WebAV/_api/av-cliper/classes/MP4Clip.html#constructor
      const videoClip = new MP4Clip(stream);
      await videoClip.ready;
      // 设置解码缓存
      this.decoderMap.set(id, videoClip);
      console.log("🚀 ~ VideoDecoder ~ decode ~ videoClip:", videoClip)
      return videoClip;
    } catch (error) {
      console.log(error);
      return null;
    }
  }

  async thumbnails(source: VideoSource) {
    // 缩略图缓存中存在，直接返回
    if (this.thumbnailsMap.has(source.id)) {
      return this.thumbnailsMap.get(source.id);
    }
    // 解码视频得到缩略图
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
    console.log("🚀 ~ VideoDecoder ~ thumbnails ~ thumbnails:", thumbnails)

    this.thumbnailsMap.set(source.id, thumbnails);

    return thumbnails;
  }
}
export const videoDecoder = new VideoDecoder();
export function useVideoDecode() {
  const imgs = ref([]); // 展示页面图片数组
  /** 内容指纹计算进度，范围 0~1，供上传/校验 UI 使用 */
  const hashProgress = ref(0)
  /** 是否正在计算文件内容指纹 */
  const hashing = ref(false)

  // 本地选择文件
  const localFile = async (file: File) => {
    /**
     * 先通过 Worker 流式计算全文件 SHA-256，得到稳定 contentId。
     * 使用流式分块而非整文件 arrayBuffer，降低大视频内存峰值。
     */
    hashing.value = true
    hashProgress.value = 0
    let id: string
    try {
      id = await getFileContentId(file, {
        onProgress: (loaded, total) => {
          hashProgress.value = total > 0 ? loaded / total : 0
        },
      })
    } finally {
      hashing.value = false
    }

    const clip = await videoDecoder.decode({
      id,
      stream: file.stream(),
    });
    if (!clip) {
      // 提示解析视频失败
      console.log('解析视频失败');
      return;
    }
    const thumbnails: any = await videoDecoder.thumbnails({
      id,
      url: URL.createObjectURL(file),
      name: file.name,
      format: file.type,
      width: clip.meta.width,
      height: clip.meta.height,
      duration: Math.round(clip.meta.duration / 1e6),
    });
    imgs.value = thumbnails.map(({ img }: any) => {
      return URL.createObjectURL(img);
    });
  }
  return {
    imgs,
    localFile,
    hashing,
    hashProgress,
  }
}