/**
 * 内容指纹计算 Worker。
 *
 * 作用：
 * 1. 在独立线程中读取视频 File，避免大文件哈希占用主线程导致页面卡顿；
 * 2. 使用 ReadableStream 分块读取 + 增量 SHA-256，避免一次性把整文件装入内存；
 * 3. 持续回传进度，并支持按 requestId 取消当前任务。
 *
 * 依赖 hash-wasm 提供可增量 update 的 SHA-256（浏览器 SubtleCrypto.digest 不便做真流式增量）。
 */
import { createSHA256 } from 'hash-wasm'
import type {
  ContentHashRequest,
  ContentHashResponse,
} from '@/types/contentHash'

/** 默认每次喂给哈希器的上限：4MB，平衡吞吐与单次计算压力 */
const DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024

/**
 * 当前活跃任务的 requestId。
 * 置为 null 或切换为其他 id 时，循环内会停止继续 update，从而实现取消。
 */
let activeRequestId: string | null = null

/**
 * 当前文件流的 reader。
 * 取消时调用 reader.cancel()，尽快结束底层读取，释放文件句柄相关资源。
 */
let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null

/** 向主线程回传结构化消息的薄封装 */
function post(message: ContentHashResponse) {
  self.postMessage(message)
}

/**
 * 对流式读取整个 File，并计算 SHA-256 摘要。
 * @param requestId 任务 id，用于进度关联与取消校验
 * @param file 待哈希的原始文件
 * @param chunkSize 单次 hasher.update 的最大字节数
 */
async function hashFile(requestId: string, file: File, chunkSize: number) {
  activeRequestId = requestId
  const total = file.size
  let loaded = 0

  // 创建增量哈希器并初始化内部状态
  const hasher = await createSHA256()
  hasher.init()

  // 不使用 arrayBuffer()：stream 按块产出数据，峰值内存接近分块大小
  const stream = file.stream()
  activeReader = stream.getReader()

  try {
    // 只要本任务仍是「当前活跃任务」，就持续读流
    while (activeRequestId === requestId) {
      const { done, value } = await activeReader.read()
      if (done) break
      if (!value || value.byteLength === 0) continue

      // 浏览器一次 read 可能大于 chunkSize，再按 chunkSize 切开喂给哈希器
      let offset = 0
      while (offset < value.byteLength) {
        // 循环中再次检查，保证 cancel 能尽快打断长 update 序列
        if (activeRequestId !== requestId) {
          throw new DOMException('Hash cancelled', 'AbortError')
        }
        const end = Math.min(offset + chunkSize, value.byteLength)
        hasher.update(value.subarray(offset, end))
        offset = end
      }

      loaded += value.byteLength
      // 每读完一块就上报进度，主线程可驱动进度条
      post({ type: 'progress', requestId, loaded, total })
    }

    // 读完后若任务已被取消，则不产出最终 digest，避免写入过期结果
    if (activeRequestId !== requestId) {
      throw new DOMException('Hash cancelled', 'AbortError')
    }

    // digest 得到十六进制摘要；加 sha256: 前缀形成可演进的 contentId
    const hex = hasher.digest('hex')
    post({
      type: 'done',
      requestId,
      contentId: `sha256:${hex}`,
    })
  } finally {
    // 无论成功、失败还是取消，都尝试释放 reader 锁，避免流悬挂
    try {
      activeReader?.releaseLock()
    } catch {
      // 锁可能已在 cancel 路径释放，忽略重复释放异常
    }
    if (activeRequestId === requestId) {
      activeRequestId = null
      activeReader = null
    }
  }
}

/**
 * Worker 消息入口：
 * - cancel：标记取消并中断 reader
 * - hash：启动异步哈希；错误通过 error 消息回传，避免未捕获 Promise 污染
 */
self.onmessage = (event: MessageEvent<ContentHashRequest>) => {
  const data = event.data

  if (data.type === 'cancel') {
    // 只取消匹配的 requestId，避免误伤其他潜在任务标识
    if (activeRequestId === data.requestId) {
      activeRequestId = null
      void activeReader?.cancel().catch(() => undefined)
      activeReader = null
    }
    return
  }

  if (data.type === 'hash') {
    const chunkSize = data.chunkSize ?? DEFAULT_CHUNK_SIZE
    void hashFile(data.requestId, data.file, chunkSize).catch((error: unknown) => {
      const message =
        error instanceof Error ? error.message : 'Unknown content hash error'
      // 取消与真正失败分开标识，主线程可映射为 AbortError
      if (error instanceof DOMException && error.name === 'AbortError') {
        post({ type: 'error', requestId: data.requestId, message: 'Aborted' })
        return
      }
      post({ type: 'error', requestId: data.requestId, message })
    })
  }
}
