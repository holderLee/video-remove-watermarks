<script setup lang="ts">
import { useRouter } from 'vue-router'
import UploadDropzone from '@/components/upload/UploadDropzone.vue'
import UploadThumbList from '@/components/upload/UploadThumbList.vue'
import { useUploadStore } from '@/stores/upload'
import { UPLOAD_LIMITS, type UploadVideoItem } from '@/types/upload'
import {
  isAcceptedVideoFile,
  isWithinSizeLimit,
  readVideoPreview,
} from '@/utils/uploadValidate'

const router = useRouter()
const uploadStore = useUploadStore()

const items = computed(() => uploadStore.items)

const extracting = computed(() => uploadStore.extracting)
const extractHint = computed(() => uploadStore.extractHint)

const readyCount = computed(
  () => items.value.filter((item) => item.status === 'ready').length,
)
const canProceed = computed(
  () =>
    readyCount.value > 0 &&
    items.value.every((item) => item.status !== 'loading') &&
    !extracting.value,
)
const atLimit = computed(() => items.value.length >= UPLOAD_LIMITS.maxCount)

function createUid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`
}

async function processFile(file: File) {
  const uid = createUid()
  const draft: UploadVideoItem = {
    uid,
    // File 不需要做成深度响应式，避免 Proxy 影响后续 createObjectURL
    file: markRaw(file),
    name: file.name,
    status: 'loading',
    progress: 8,
  }
  uploadStore.addItem(draft)

  const tick = window.setInterval(() => {
    const current = uploadStore.items.find((item) => item.uid === uid)
    if (!current || current.status !== 'loading') {
      window.clearInterval(tick)
      return
    }
    uploadStore.updateItem(uid, {
      progress: Math.min(current.progress + 12, 90),
    })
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

    const current = uploadStore.items.find((item) => item.uid === uid)
    if (!current) {
      URL.revokeObjectURL(preview.coverUrl)
      return
    }

    uploadStore.updateItem(uid, {
      status: 'ready',
      progress: 100,
      duration: preview.duration,
      coverUrl: preview.coverUrl,
    })
  } catch (error) {
    const current = uploadStore.items.find((item) => item.uid === uid)
    if (!current) return
    uploadStore.updateItem(uid, {
      status: 'error',
      progress: 0,
      errorMessage: error instanceof Error ? error.message : 'Upload failed',
    })
  } finally {
    window.clearInterval(tick)
  }
}

async function handleFiles(files: File[]) {
  const remain = UPLOAD_LIMITS.maxCount - uploadStore.items.length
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
  uploadStore.removeItem(uid)
}

async function handleProceed() {
  if (extracting.value) return

  if (
    readyCount.value <= 0 ||
    items.value.some((item) => item.status === 'loading')
  ) {
    ElMessage.warning('Please wait until at least one video is ready')
    return
  }

  const firstReady = uploadStore.readyItems[0]
  if (!firstReady) {
    ElMessage.warning('Please upload a video first')
    return
  }

  const activeStillValid = uploadStore.readyItems.some(
    (item) => item.uid === uploadStore.activeUid,
  )
  if (!activeStillValid) {
    uploadStore.setActive(firstReady.uid)
  }

  try {
    await uploadStore.extractAllReadyFrames()
    await router.push({ name: 'edit' })
  } catch (error) {
    ElMessage.error(
      error instanceof Error ? error.message : 'Frame extraction failed',
    )
  }
}
</script>

<template>
  <main class="upload-page">
    <section class="upload-page__hero">
      <h1 class="upload-page__title">Watermarks/Subtitles Remover</h1>
      <p class="upload-page__subtitle">Please upload the video</p>
    </section>

    <UploadDropzone
      :disabled="atLimit || extracting"
      :current-count="items.length"
      @files="handleFiles"
    />

    <UploadThumbList
      :items="items"
      :can-proceed="canProceed"
      :extracting="extracting"
      :extract-hint="extractHint"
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
