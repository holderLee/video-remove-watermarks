<script setup lang="ts">
import { Close } from '@element-plus/icons-vue'
import type { SelectionModule } from '@/types/edit'
import { formatHms, parseTimeToSec } from '@/utils/timeFormat'

const props = defineProps<{
  module: SelectionModule
  index: number
  maxDuration: number
  active?: boolean
}>()

const emit = defineEmits<{
  select: [id: string]
  remove: [id: string]
  change: [id: string, patch: Partial<SelectionModule>]
}>()

const title = computed(() =>
  props.module.kind === 'subtitle'
    ? `Subtitle ${props.index}`
    : `Watermark ${props.index}`,
)

const startText = ref(formatHms(props.module.startSec))
const endText = ref(formatHms(props.module.endSec))

watch(
  () => [props.module.startSec, props.module.endSec] as const,
  ([start, end]) => {
    startText.value = formatHms(start)
    endText.value = formatHms(end)
  },
)

function commitStart() {
  const sec = parseTimeToSec(startText.value)
  if (sec == null) {
    startText.value = formatHms(props.module.startSec)
    return
  }
  const next = Math.min(sec, props.module.endSec)
  emit('change', props.module.id, { startSec: next })
  startText.value = formatHms(next)
}

function commitEnd() {
  const sec = parseTimeToSec(endText.value)
  if (sec == null) {
    endText.value = formatHms(props.module.endSec)
    return
  }
  const capped = Math.min(sec, props.maxDuration || sec)
  const next = Math.max(capped, props.module.startSec)
  emit('change', props.module.id, { endSec: next })
  endText.value = formatHms(next)
}
</script>

<template>
  <section
    class="module-card"
    :class="{ 'is-active': active }"
    role="button"
    tabindex="0"
    @click="emit('select', module.id)"
    @keydown.enter.prevent="emit('select', module.id)"
  >
    <header class="module-card__head">
      <h3 class="module-card__title">{{ title }}</h3>
      <el-button
        class="module-card__close"
        circle
        size="small"
        :aria-label="`Remove ${title}`"
        @click.stop="emit('remove', module.id)"
      >
        <el-icon :size="12"><Close /></el-icon>
      </el-button>
    </header>

    <div class="module-card__field" @click.stop="emit('select', module.id)">
      <span class="module-card__label">Duration</span>
      <div class="module-card__times">
        <el-input
          v-model="startText"
          size="small"
          class="module-card__time"
          @change="commitStart"
          @focus="emit('select', module.id)"
        />
        <span class="module-card__dash">-</span>
        <el-input
          v-model="endText"
          size="small"
          class="module-card__time"
          @change="commitEnd"
          @focus="emit('select', module.id)"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.module-card {
  position: relative;
  width: 100%;
  min-width: 0;
  padding: 14px;
  border-radius: 12px;
  border: 1px solid #e8ebf0;
  background: #f5f6f8;
  box-sizing: border-box;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    background 0.15s ease;
}

/* 仅选中时高亮，默认统一灰底 */
.module-card.is-active {
  background: #f3eeff;
  border-color: #7c5cff;
  box-shadow: 0 0 0 1px rgba(124, 92, 255, 0.12);
}

.module-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
  min-width: 0;
}

.module-card__title {
  margin: 0;
  min-width: 0;
  font-size: 0.9375rem;
  font-weight: 700;
  color: #1f2937;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-card__close {
  flex-shrink: 0;
  width: 22px !important;
  height: 22px !important;
  min-height: 22px !important;
  padding: 0 !important;
  border: none;
  background: transparent !important;
  color: #9aa3b2 !important;
}

.module-card__close:hover {
  color: #6b7280 !important;
  background: rgba(0, 0, 0, 0.04) !important;
}

/* Duration 左右布局：左侧文案，右侧时间编辑 */
.module-card__field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.module-card__label {
  flex-shrink: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  color: #6b7280;
}

.module-card__times {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1;
  max-width: 220px;
}

.module-card__time {
  min-width: 0;
  width: 100%;
}

.module-card__time :deep(.el-input__wrapper) {
  height: 32px;
  min-height: 32px;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 0 0 1px #e5e7eb inset;
  padding-left: 4px;
  padding-right: 4px;
}

.module-card__time :deep(.el-input__inner) {
  height: 32px;
  line-height: 32px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  font-size: 0.75rem;
}

.module-card__dash {
  color: #9aa3b2;
  font-weight: 600;
}
</style>
