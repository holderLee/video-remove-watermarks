/**
 * 内容指纹（contentId）计算相关的消息协议类型。
 *
 * 主线程与 Web Worker 通过 postMessage 通信时使用本文件类型，
 * 保证双方对「开始哈希 / 取消 / 进度 / 完成 / 失败」的字段约定一致。
 */

/**
 * 主线程 → Worker 的请求体。
 * - hash：携带 File，启动一次全文件流式 SHA-256
 * - cancel：按 requestId 取消正在进行的哈希，避免换文件后后台继续读盘
 */
export type ContentHashRequest =
  | {
      type: 'hash'
      /** 本次任务唯一标识，用于进度回传与取消时精确匹配 */
      requestId: string
      /** 用户选择的原始文件；Worker 内通过 file.stream() 流式读取 */
      file: File
      /**
       * 单次写入哈希器的最大字节数（默认由 Worker 侧定为 4MB）。
       * 控制增量 update 的粒度，降低单次 CPU 突发与临时视图开销。
       */
      chunkSize?: number
    }
  | {
      type: 'cancel'
      /** 要取消的任务 id，必须与对应 hash 请求的 requestId 一致 */
      requestId: string
    }

/**
 * Worker → 主线程的响应体。
 * - progress：已读取字节 / 总字节，供 UI 展示校验进度
 * - done：返回最终 contentId（带算法前缀）
 * - error：哈希失败或被取消时的错误信息
 */
export type ContentHashResponse =
  | {
      type: 'progress'
      requestId: string
      /** 已从文件流中读取并参与哈希的字节数 */
      loaded: number
      /** 文件总字节数（file.size） */
      total: number
    }
  | {
      type: 'done'
      requestId: string
      /**
       * 内容寻址 id，格式：`sha256:<64 位十六进制>`。
       * 前缀标明算法，便于日后若切换 BLAKE3 等算法时做兼容迁移。
       */
      contentId: string
    }
  | {
      type: 'error'
      requestId: string
      /** 可读错误信息；取消场景约定为 "Aborted" */
      message: string
    }
