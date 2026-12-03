/** 上传列表单项状态 */
export type UploadItemStatus = 'loading' | 'ready' | 'error'

/** 上传页展示用的视频条目（与编辑页解码数据解耦） */
export interface UploadVideoItem {
  /** 本地临时 id（文件选择时生成） */
  uid: string
  file: File
  name: string
  status: UploadItemStatus
  /** 0~100，loading 时展示 */
  progress: number
  /** 封面 ObjectURL，ready 后可用 */
  coverUrl?: string
  /** 秒 */
  duration?: number
  errorMessage?: string
  /**
   * 内容指纹（sha256:...），抽帧时由 getFileContentId 写入。
   * 同时作为 OPFS / videoDecoder 缓存键。
   */
  contentId?: string
  /**
   * 时间轴帧列表（Further Settings 抽帧后写入）。
   * timeSec 与预览 video.currentTime 同一时间基；url 必须成对 revoke。
   */
  frames?: VideoTimelineFrame[]
}

/** 编辑页时间轴单帧：画面 + 对应秒数 */
export interface VideoTimelineFrame {
  url: string
  /** 秒，与 HTMLVideoElement.currentTime 对齐 */
  timeSec: number
}

export const UPLOAD_LIMITS = {
  maxCount: 5,
  /** 体积上限（MB）；超出在上传阶段直接拦截，避免浏览器端解码/抽帧过重 */
  maxSizeMB: 10,
  maxDurationSec: 360,
  acceptExt: ['.mp4', '.mov'] as const,
  acceptMime: ['video/mp4', 'video/quicktime'] as const,
} as const
