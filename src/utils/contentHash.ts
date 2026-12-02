/**
 * 主线程侧的内容指纹 API。
 *
 * 职责：
 * - 创建并管理 contentHash Worker 的生命周期；
 * - 把 File 交给 Worker 做流式全量 SHA-256；
 * - 向调用方暴露进度回调与 AbortSignal 取消能力；
 * - 在完成/失败/取消后 terminate Worker，防止后台线程残留。
 */
import type {
  ContentHashRequest,
  ContentHashResponse,
} from '@/types/contentHash'

/** getFileContentId 的可选配置 */
export interface GetFileContentIdOptions {
  /**
   * 传给 Worker 的分块上限（字节）。
   * 不传则使用 Worker 内默认值（4MB）。
   */
  chunkSize?: number
  /**
   * 哈希进度回调。
   * loaded：已处理字节；total：文件总大小。可用于 UI 进度条。
   */
  onProgress?: (loaded: number, total: number) => void
  /**
   * 标准取消信号。
   * abort 后会通知 Worker 停止读流，并向调用方 reject AbortError。
   */
  signal?: AbortSignal
}

/**
 * 计算文件的内容寻址 id（全文件 SHA-256）。
 *
 * 为什么走 Worker + 流式读取：
 * - 大视频若用 file.arrayBuffer() 会把整文件装进 JS 堆，易导致卡顿或崩溃；
 * - 哈希计算本身偏 CPU，放到 Worker 可减少对主线程交互的影响；
 * - 返回值带算法前缀，便于缓存键长期演进。
 *
 * @param file 用户选择的本地文件
 * @param options 进度、取消、分块等选项
 * @returns Promise<string> 形如 `sha256:<hex>`
 */
export function getFileContentId(
  file: File,
  options: GetFileContentIdOptions = {},
): Promise<string> {
  // 入参校验：非 File / 空文件直接失败，避免启动无意义的 Worker
  if (!(file instanceof File)) {
    return Promise.reject(new TypeError('getFileContentId expects a File'))
  }
  if (file.size <= 0) {
    return Promise.reject(new Error('Empty file cannot generate contentId'))
  }
  // 若调用前信号已 abort，立即失败，不再创建 Worker
  if (options.signal?.aborted) {
    return Promise.reject(new DOMException('Hash cancelled', 'AbortError'))
  }

  // requestId 用于把 progress/done/error 精确对应到这一次调用
  const requestId = crypto.randomUUID()

  /**
   * Vite 会把该 URL 编译为独立 Worker 产物。
   * type:'module' 允许 Worker 内使用 ESM import（如 hash-wasm）。
   */
  const worker = new Worker(
    new URL('../workers/contentHash.worker.ts', import.meta.url),
    { type: 'module' },
  )

  return new Promise<string>((resolve, reject) => {
    /** 防止 progress 晚到或重复消息导致 resolve/reject 多次触发 */
    let settled = false

    /** 统一收尾：移除 abort 监听并销毁 Worker */
    const cleanup = () => {
      options.signal?.removeEventListener('abort', onAbort)
      worker.terminate()
    }

    const settleReject = (error: Error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }

    const settleResolve = (contentId: string) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(contentId)
    }

    /** 用户或上层 abort 时：先通知 Worker 停读，再对 Promise 失败 */
    const onAbort = () => {
      const cancelMessage: ContentHashRequest = {
        type: 'cancel',
        requestId,
      }
      worker.postMessage(cancelMessage)
      settleReject(new DOMException('Hash cancelled', 'AbortError'))
    }

    options.signal?.addEventListener('abort', onAbort, { once: true })

    // 接收 Worker 进度与结果
    worker.onmessage = (event: MessageEvent<ContentHashResponse>) => {
      const data = event.data
      // 忽略不属于本次 requestId 的消息（防御性处理）
      if (data.requestId !== requestId) return

      if (data.type === 'progress') {
        options.onProgress?.(data.loaded, data.total)
        return
      }

      if (data.type === 'done') {
        settleResolve(data.contentId)
        return
      }

      if (data.type === 'error') {
        // Worker 侧取消统一用 "Aborted"，这里映射为标准 AbortError
        if (data.message === 'Aborted') {
          settleReject(new DOMException('Hash cancelled', 'AbortError'))
          return
        }
        settleReject(new Error(data.message))
      }
    }

    // Worker 脚本加载失败、运行时崩溃等走 onerror
    worker.onerror = (event) => {
      settleReject(
        new Error(event.message || 'Content hash worker crashed'),
      )
    }

    // 启动哈希：File 可通过 structured clone 传给 Worker
    const startMessage: ContentHashRequest = {
      type: 'hash',
      requestId,
      file,
      chunkSize: options.chunkSize,
    }
    worker.postMessage(startMessage)
  })
}
