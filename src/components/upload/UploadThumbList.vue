<script setup lang="ts">
import { Close } from '@element-plus/icons-vue'
import type { UploadVideoItem } from '@/types/upload'
import { formatDuration } from '@/utils/uploadValidate'

const props = defineProps<{
  items: UploadVideoItem[]
  canProceed: boolean
  extracting?: boolean
  extractHint?: string
}>()

const emit = defineEmits<{
  remove: [uid: string]
  proceed: []
}>()

const proceedLabel = computed(() => {
  if (!props.extracting) return 'Further Settings'
  const hint = props.extractHint?.trim()
  return hint ? `Extracting ${hint}` : 'Extracting frames…'
})
</script>

<template>
  <div v-if="items.length" class="thumb-row">
    <ul class="thumb-list" aria-label="Uploaded videos">
      <li
        v-for="item in items"
        :key="item.uid"
        class="thumb-item"
        :class="`is-${item.status}`"
      >
        <template v-if="item.status === 'ready' && item.coverUrl">
          <img
            class="thumb-item__cover"
            :src="item.coverUrl"
            :alt="item.name"
            draggable="false"
          />
          <el-button
            class="thumb-item__remove"
            circle
            size="small"
            :disabled="extracting"
            :aria-label="`Remove ${item.name}`"
            @click.stop="emit('remove', item.uid)"
          >
            <el-icon :size="12"><Close /></el-icon>
          </el-button>
          <span class="thumb-item__duration">
            {{ formatDuration(item.duration ?? 0) }}
          </span>
        </template>

        <template v-else-if="item.status === 'loading'">
          <div class="thumb-item__loading">
            <el-progress
              type="circle"
              :percentage="item.progress"
              :width="36"
              :stroke-width="3"
              color="#5b6cff"
            />
            <span class="thumb-item__progress">{{ item.progress }}%</span>
          </div>
        </template>

        <template v-else>
          <div class="thumb-item__error">
            <el-button
              class="thumb-item__remove"
              circle
              size="small"
              :disabled="extracting"
              :aria-label="`Remove ${item.name}`"
              @click.stop="emit('remove', item.uid)"
            >
              <el-icon :size="12"><Close /></el-icon>
            </el-button>
            <span>{{ item.errorMessage || 'Failed' }}</span>
          </div>
        </template>
      </li>
    </ul>

    <el-button
      class="further-btn"
      type="primary"
      :disabled="!canProceed || extracting"
      :loading="extracting"
      @click.stop="emit('proceed')"
    >
      {{ proceedLabel }}
    </el-button>
  </div>
</template>

<style scoped>
.thumb-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  width: 100%;
  max-width: 720px;
  margin-top: 28px;
  flex-wrap: wrap;
}

.thumb-list {
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
  flex-wrap: wrap;
}

.thumb-item {
  position: relative;
  width: 96px;
  height: 96px;
  aspect-ratio: 1 / 1;
  border-radius: 12px;
  overflow: hidden;
  background: #d8dee8;
  flex-shrink: 0;
  box-shadow: 0 4px 14px rgba(40, 55, 80, 0.12);
}

.thumb-item__cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.thumb-item__remove {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 20px !important;
  height: 20px !important;
  min-height: 20px !important;
  padding: 0 !important;
  border: none;
  background: rgba(0, 0, 0, 0.55) !important;
  color: #fff !important;
}

.thumb-item__remove:hover {
  background: rgba(0, 0, 0, 0.75) !important;
  color: #fff !important;
}

.thumb-item__duration {
  position: absolute;
  left: 6px;
  bottom: 6px;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.thumb-item__loading,
.thumb-item__error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 100%;
  padding: 8px;
  text-align: center;
  color: #5b6577;
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1.2;
  background: linear-gradient(160deg, #cfd6e2 0%, #aeb8c8 100%);
}

.thumb-item__error {
  color: #8a3b3b;
  background: linear-gradient(160deg, #eadede 0%, #d5c0c0 100%);
}

.thumb-item__loading :deep(.el-progress__text) {
  display: none;
}

.thumb-item__progress {
  color: #3d4658;
}

.further-btn {
  flex-shrink: 0;
  height: auto !important;
  padding: 12px 22px !important;
  border: none !important;
  border-radius: 10px !important;
  font-size: 0.9375rem !important;
  font-weight: 700 !important;
  letter-spacing: 0.01em;
  background: linear-gradient(90deg, #4158d0 0%, #c850c0 100%) !important;
  box-shadow: 0 8px 20px rgba(100, 70, 180, 0.28);
}

.further-btn:hover:not(.is-disabled) {
  filter: brightness(1.04);
  box-shadow: 0 10px 24px rgba(100, 70, 180, 0.34);
}

.further-btn.is-disabled {
  opacity: 0.45;
  box-shadow: none;
}

@media (max-width: 720px) {
  .thumb-row {
    justify-content: flex-start;
  }

  .further-btn {
    width: 100%;
  }
}
</style>
