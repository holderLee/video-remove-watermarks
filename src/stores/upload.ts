import { defineStore } from 'pinia'
import {
  extractVideoFrames,
  videoDecoder,
} from '@/hooks/useVideoDecode'
import type { UploadVideoItem } from '@/types/upload'

function revokeCover(item: UploadVideoItem) {
  if (item.coverUrl?.startsWith('blob:')) {
    URL.revokeObjectURL(item.coverUrl)
  }
}

function revokeFrames(item: UploadVideoItem) {
  if (!item.frames?.length) return
  for (const frame of item.frames) {
    if (frame.url.startsWith('blob:')) {
      URL.revokeObjectURL(frame.url)
    }
  }
}

function revokeItemResources(item: UploadVideoItem) {
  revokeCover(item)
  revokeFrames(item)
  if (item.contentId) {
    videoDecoder.dispose(item.contentId)
  }
}

/**
 * 上传页 ↔ 编辑页共享的视频列表。
 * File / coverUrl / frames 仅存于内存，刷新页面会丢失（符合本地处理场景）。
 */
export const useUploadStore = defineStore('upload', () => {
  const items = ref<UploadVideoItem[]>([])
  const activeUid = ref<string | null>(null)
  /** Further Settings 批量抽帧中 */
  const extracting = ref(false)
  /** 抽帧进度文案，如 "2/3 Extracting…" */
  const extractHint = ref('')

  const readyItems = computed(() =>
    items.value.filter((item) => item.status === 'ready'),
  )

  const activeItem = computed(
    () =>
      readyItems.value.find((item) => item.uid === activeUid.value) ??
      readyItems.value[0] ??
      null,
  )

  function setItems(next: UploadVideoItem[]) {
    items.value = next
    activeUid.value = readyItems.value[0]?.uid ?? null
  }

  function replaceItems(next: UploadVideoItem[]) {
    for (const item of items.value) {
      if (!next.some((n) => n.uid === item.uid)) {
        revokeItemResources(item)
      }
    }
    setItems(next)
  }

  function addItem(item: UploadVideoItem) {
    items.value.push(item)
    if (item.status === 'ready' && !activeUid.value) {
      activeUid.value = item.uid
    }
  }

  function updateItem(uid: string, patch: Partial<UploadVideoItem>) {
    const target = items.value.find((item) => item.uid === uid)
    if (!target) return
    if (patch.frames && target.frames && patch.frames !== target.frames) {
      revokeFrames(target)
    }
    Object.assign(target, patch)
    if (target.status === 'ready' && !activeUid.value) {
      activeUid.value = target.uid
    }
  }

  function removeItem(uid: string) {
    const index = items.value.findIndex((item) => item.uid === uid)
    if (index < 0) return
    const [removed] = items.value.splice(index, 1)
    if (removed) revokeItemResources(removed)
    if (activeUid.value === uid) {
      activeUid.value = readyItems.value[0]?.uid ?? null
    }
  }

  function setActive(uid: string) {
    if (readyItems.value.some((item) => item.uid === uid)) {
      activeUid.value = uid
    }
  }

  function clearAll() {
    for (const item of items.value) {
      revokeItemResources(item)
    }
    items.value = []
    activeUid.value = null
    extracting.value = false
    extractHint.value = ''
  }

  /**
   * 对所有 ready 视频执行抽帧（已有带 timeSec 的 frames 则跳过）。
   * 顺序处理，降低多片同时解码的内存峰值。
   */
  async function extractAllReadyFrames() {
    const targets = readyItems.value
    if (!targets.length) {
      throw new Error('No ready videos to extract')
    }

    extracting.value = true
    extractHint.value = `0/${targets.length}`

    try {
      for (let i = 0; i < targets.length; i++) {
        const item = targets[i]!
        extractHint.value = `${i + 1}/${targets.length}`

        if (item.frames?.length && item.contentId) {
          continue
        }

        const { contentId, frames } = await extractVideoFrames(item.file)
        updateItem(item.uid, { contentId, frames })

        videoDecoder.dispose(contentId)
      }

      const keepId = activeItem.value?.contentId
      videoDecoder.disposeExcept(keepId)
    } finally {
      extracting.value = false
      extractHint.value = ''
    }
  }

  return {
    items,
    activeUid,
    extracting,
    extractHint,
    readyItems,
    activeItem,
    setItems,
    replaceItems,
    addItem,
    updateItem,
    removeItem,
    setActive,
    clearAll,
    extractAllReadyFrames,
  }
})
