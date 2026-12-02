<script setup lang="ts">
import { UploadFilled } from '@element-plus/icons-vue'
import type { UploadProps, UploadRawFile } from 'element-plus'
import { UPLOAD_LIMITS } from '@/types/upload'

const props = defineProps<{
  disabled?: boolean
  /** 当前已选数量，满员时禁用拖拽区 */
  currentCount?: number
}>()

const emit = defineEmits<{
  files: [files: File[]]
}>()

const acceptAttr = [...UPLOAD_LIMITS.acceptExt, ...UPLOAD_LIMITS.acceptMime].join(',')

const isDisabled = computed(
  () => props.disabled || (props.currentCount ?? 0) >= UPLOAD_LIMITS.maxCount,
)

/** 同一次多选会连续触发 beforeUpload，先攒齐再一次性抛给页面 */
let pendingFiles: File[] = []
let flushScheduled = false

function flushPendingFiles() {
  flushScheduled = false
  const files = pendingFiles
  pendingFiles = []
  if (files.length) emit('files', files)
}

/**
 * 拦截 el-upload 默认上传：仅把 RawFile 交给页面做本地预览。
 * 返回 false，避免进入 action / http-request。
 */
const beforeUpload: UploadProps['beforeUpload'] = (rawFile: UploadRawFile) => {
  if (isDisabled.value) return false
  pendingFiles.push(rawFile)
  if (!flushScheduled) {
    flushScheduled = true
    queueMicrotask(flushPendingFiles)
  }
  return false
}
</script>

<template>
  <el-upload
    class="upload-dropzone"
    drag
    multiple
    :disabled="isDisabled"
    :accept="acceptAttr"
    :show-file-list="false"
    :before-upload="beforeUpload"
  >
    <el-icon class="upload-dropzone__icon"><UploadFilled /></el-icon>
    <div class="upload-dropzone__title">Drag and Drop video here</div>
    <div class="upload-dropzone__hint">
      File Format: MOV / MP4. Note: the video support max size &lt;
      {{ UPLOAD_LIMITS.maxSizeMB }}M, duration &lt; {{ UPLOAD_LIMITS.maxDurationSec }}s,
      maximum {{ UPLOAD_LIMITS.maxCount }} videos allowed
    </div>
  </el-upload>
</template>

<style scoped>
.upload-dropzone {
  width: 100%;
  max-width: 720px;
}

.upload-dropzone :deep(.el-upload) {
  width: 100%;
}

.upload-dropzone :deep(.el-upload-dragger) {
  width: 100%;
  min-height: 280px;
  padding: 40px 32px;
  border: none;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 8px 28px rgba(70, 90, 120, 0.08);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  transition:
    box-shadow 0.2s ease,
    background 0.2s ease;
}

.upload-dropzone :deep(.el-upload-dragger:hover) {
  border-color: transparent;
  box-shadow: 0 12px 32px rgba(70, 90, 120, 0.12);
}

.upload-dropzone :deep(.el-upload-dragger.is-dragover) {
  background: #f7faff;
  box-shadow: 0 0 0 2px #6b8cff inset, 0 12px 32px rgba(70, 90, 120, 0.12);
}

.upload-dropzone__icon {
  font-size: 64px;
  color: #9ca8b8;
  margin-bottom: 12px;
}

.upload-dropzone__title {
  margin: 0 0 10px;
  font-size: 1.125rem;
  font-weight: 700;
  color: #1a1f2c;
  letter-spacing: -0.01em;
  line-height: 1.4;
}

.upload-dropzone__hint {
  margin: 0 auto;
  max-width: 520px;
  font-size: 0.75rem;
  line-height: 1.55;
  color: #8b95a8;
  text-align: center;
}

.upload-dropzone :deep(.el-upload.is-disabled .el-upload-dragger) {
  opacity: 0.55;
  cursor: not-allowed;
  background: #fff;
}
</style>
