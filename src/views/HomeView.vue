<script setup lang="ts">
import UploadDropzone from '@/components/upload/UploadDropzone.vue'
import UploadThumbList from '@/components/upload/UploadThumbList.vue'
import { UPLOAD_LIMITS, type UploadVideoItem } from '@/types/upload'
import {
  isAcceptedVideoFile,
  isWithinSizeLimit,
  readVideoPreview,
} from '@/utils/uploadValidate'

const items = ref<UploadVideoItem[]>([])

const readyCount = computed(
  () => items.value.filter((item) => item.status === 'ready').length,
)
const canProceed = computed(
  () => readyCount.value > 0 && items.value.every((item) => item.status !== 'loading'),
)
const atLimit = computed(() => items.value.length >= UPLOAD_LIMITS.maxCount)

function revokeCover(item: UploadVideoItem) {
  if (item.coverUrl?.startsWith('blob:')) {
    URL.revokeObjectURL(item.coverUrl)
  }
}

function createUid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`
}

async function processFile(file: File) {
  const uid = createUid()
  const draft: UploadVideoItem = {
    uid,
    file,
    name: file.name,
    status: 'loading',
    progress: 8,
  }
  items.value.push(draft)

  const tick = window.setInterval(() => {
    const current = items.value.find((item) => item.uid === uid)
    if (!current || current.status !== 'loading') {
      window.clearInterval(tick)
      return
    }
    current.progress = Math.min(current.progress + 12, 90)
  }, 180)

  try {
    if (!isAcceptedVideoFile(file)) {
      throw new Error('Format invalid')
    }
    if (!isWithinSizeLimit(file)) {
      throw new Error(`Max ${UPLOAD_LIMITS.maxSizeMB}M`)
    }

    const preview = await readVideoPreview(file)
    if (preview.duration > UPLOAD_LIMITS.maxDurationSec) {
      URL.revokeObjectURL(preview.coverUrl)
      throw new Error(`Max ${UPLOAD_LIMITS.maxDurationSec}s`)
    }

    const current = items.value.find((item) => item.uid === uid)
    if (!current) {
      URL.revokeObjectURL(preview.coverUrl)
      return
    }

    current.status = 'ready'
    current.progress = 100
    current.duration = preview.duration
    current.coverUrl = preview.coverUrl
  } catch (error) {
    const current = items.value.find((item) => item.uid === uid)
    if (!current) return
    current.status = 'error'
    current.progress = 0
    current.errorMessage =
      error instanceof Error ? error.message : 'Upload failed'
  } finally {
    window.clearInterval(tick)
  }
}

async function handleFiles(files: File[]) {
  const remain = UPLOAD_LIMITS.maxCount - items.value.length
  if (remain <= 0) {
    ElMessage.warning(`Maximum ${UPLOAD_LIMITS.maxCount} videos allowed`)
    return
  }

  const queue = files.slice(0, remain)
  if (files.length > remain) {
    ElMessage.warning(`Only ${remain} more video(s) can be added`)
  }

  await Promise.all(queue.map((file) => processFile(file)))
}

function removeItem(uid: string) {
  const index = items.value.findIndex((item) => item.uid === uid)
  if (index < 0) return
  const [removed] = items.value.splice(index, 1)
  if (removed) revokeCover(removed)
}

function handleProceed() {
  if (!canProceed.value) return
  ElMessage.success(
    `${readyCount.value} video(s) ready. Edit page will come after you confirm this layout.`,
  )
}

onBeforeUnmount(() => {
  for (const item of items.value) {
    revokeCover(item)
  }
})
</script>

<template>
  <main class="upload-page">
    <section class="upload-page__hero">
      <h1 class="upload-page__title">Watermarks/Subtitles Remover</h1>
      <p class="upload-page__subtitle">Please upload the video</p>
    </section>

    <UploadDropzone
      :disabled="atLimit"
      :current-count="items.length"
      @files="handleFiles"
    />

    <UploadThumbList
      :items="items"
      :can-proceed="canProceed"
      @remove="removeItem"
      @proceed="handleProceed"
    />
  </main>
</template>

<style scoped>
.upload-page {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-height: 100svh;
  padding: 72px 24px 80px;
  box-sizing: border-box;
  background:
    radial-gradient(1200px 520px at 50% -10%, #e8eef8 0%, transparent 60%),
    linear-gradient(180deg, #eef2f7 0%, #f5f7fb 45%, #eef2f8 100%);
}

.upload-page__hero {
  text-align: center;
  margin-bottom: 48px;
}

.upload-page__title {
  margin: 0 0 12px;
  font-size: clamp(1.75rem, 2.4vw, 2.25rem);
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #1c2333;
  line-height: 1.2;
}

.upload-page__subtitle {
  margin: 0;
  font-size: 1rem;
  color: #8b95a8;
  font-weight: 500;
}
</style>
