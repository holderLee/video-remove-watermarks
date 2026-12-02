import { UPLOAD_LIMITS } from '@/types/upload'

export function isAcceptedVideoFile(file: File): boolean {
  const name = file.name.toLowerCase()
  const extOk = UPLOAD_LIMITS.acceptExt.some((ext) => name.endsWith(ext))
  const mimeOk =
    !file.type ||
    UPLOAD_LIMITS.acceptMime.includes(
      file.type as (typeof UPLOAD_LIMITS.acceptMime)[number],
    )
  return extOk || mimeOk
}

export function isWithinSizeLimit(file: File): boolean {
  return file.size <= UPLOAD_LIMITS.maxSizeMB * 1024 * 1024
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

/**
 * 从本地 File 读取时长与封面帧（不走解码管线，仅供上传列表预览）。
 */
export function readVideoPreview(file: File): Promise<{
  duration: number
  coverUrl: string
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true
    video.src = objectUrl

    const cleanupVideo = () => {
      video.removeAttribute('src')
      video.load()
    }

    video.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      cleanupVideo()
      reject(new Error('Unable to read video metadata'))
    }

    video.onloadedmetadata = () => {
      const duration = video.duration
      if (!Number.isFinite(duration) || duration <= 0) {
        URL.revokeObjectURL(objectUrl)
        cleanupVideo()
        reject(new Error('Invalid video duration'))
        return
      }

      // 取接近开头的一帧作封面，避免部分编码在 0 黑帧
      const seekTo = Math.min(0.1, duration / 2)
      video.currentTime = seekTo
    }

    video.onseeked = () => {
      const durationSec = video.duration
      try {
        const canvas = document.createElement('canvas')
        const w = video.videoWidth || 160
        const h = video.videoHeight || 280
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          throw new Error('Canvas unavailable')
        }
        ctx.drawImage(video, 0, 0, w, h)
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl)
            cleanupVideo()
            if (!blob) {
              reject(new Error('Failed to export cover'))
              return
            }
            resolve({
              duration: durationSec,
              coverUrl: URL.createObjectURL(blob),
            })
          },
          'image/jpeg',
          0.85,
        )
      } catch (error) {
        URL.revokeObjectURL(objectUrl)
        cleanupVideo()
        reject(error)
      }
    }
  })
}
