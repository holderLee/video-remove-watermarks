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
}

export const UPLOAD_LIMITS = {
  maxCount: 5,
  maxSizeMB: 400,
  maxDurationSec: 360,
  acceptExt: ['.mp4', '.mov'] as const,
  acceptMime: ['video/mp4', 'video/quicktime'] as const,
} as const
