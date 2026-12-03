<script setup lang="ts">
import SelectionOverlayLayer from '@/components/edit/SelectionOverlayLayer.vue'
import {
  getVideoContentBox,
  type SelectionModule,
  type SelectionRect,
  type VideoContentBox,
} from '@/types/edit'
import type { UploadVideoItem } from '@/types/upload'

const props = defineProps<{
  item: UploadVideoItem | null
  currentTime: number
  modules: SelectionModule[]
  activeModuleId: string | null
}>()

const emit = defineEmits<{
  'update:currentTime': [time: number]
  duration: [sec: number]
  playChange: [playing: boolean]
  selectModule: [id: string]
  removeModule: [id: string]
  changeRect: [id: string, rect: SelectionRect]
  /** 实际视频画面尺寸（非容器留白区域），供透明框坐标系使用 */
  contentSize: [size: { width: number; height: number }]
}>()

const previewRootRef = ref<HTMLElement | null>(null)
const videoRef = ref<HTMLVideoElement | null>(null)
const objectUrl = ref<string | null>(null)
const containerSize = ref({ width: 0, height: 0 })
const videoNaturalSize = ref({ width: 0, height: 0 })
let resizeObserver: ResizeObserver | null = null
/** 播放中用 rAF 高频同步 currentTime，避免 timeupdate（约 4Hz）导致指针跳动 */
let timeRafId = 0

function stopTimeRaf() {
  if (timeRafId) {
    cancelAnimationFrame(timeRafId)
    timeRafId = 0
  }
}

function emitVideoTime() {
  const video = videoRef.value
  if (!video) return
  emit('update:currentTime', video.currentTime)
}

function startTimeRaf() {
  stopTimeRaf()
  const tick = () => {
    const video = videoRef.value
    if (!video || video.paused || video.ended) {
      timeRafId = 0
      return
    }
    emit('update:currentTime', video.currentTime)
    timeRafId = requestAnimationFrame(tick)
  }
  timeRafId = requestAnimationFrame(tick)
}

const contentBox = computed<VideoContentBox>(() =>
  getVideoContentBox(
    containerSize.value.width,
    containerSize.value.height,
    videoNaturalSize.value.width,
    videoNaturalSize.value.height,
  ),
)

const overlayHostStyle = computed(() => ({
  left: `${contentBox.value.x}px`,
  top: `${contentBox.value.y}px`,
  width: `${contentBox.value.width}px`,
  height: `${contentBox.value.height}px`,
}))

function emitContentSize() {
  const box = contentBox.value
  if (box.width <= 0 || box.height <= 0) return
  emit('contentSize', {
    width: Math.round(box.width),
    height: Math.round(box.height),
  })
}

function updateContainerSize() {
  const el = previewRootRef.value
  if (!el) return
  const width = Math.round(el.clientWidth)
  const height = Math.round(el.clientHeight)
  if (width <= 0 || height <= 0) return
  containerSize.value = { width, height }
  emitContentSize()
}

onMounted(() => {
  const el = previewRootRef.value
  if (!el || typeof ResizeObserver === 'undefined') {
    updateContainerSize()
    return
  }
  resizeObserver = new ResizeObserver(() => updateContainerSize())
  resizeObserver.observe(el)
  updateContainerSize()
})

watch(
  () => props.item?.uid,
  () => {
    stopTimeRaf()
    if (objectUrl.value) {
      URL.revokeObjectURL(objectUrl.value)
      objectUrl.value = null
    }
    // 先清零自然尺寸 → contentBox 为 0 → 隐藏透明框，避免切片中间态撑满容器
    videoNaturalSize.value = { width: 0, height: 0 }
    if (props.item?.file) {
      objectUrl.value = URL.createObjectURL(toRaw(props.item.file))
    }
    nextTick(() => {
      const video = videoRef.value
      if (!video) return
      video.load()
      video.currentTime = 0
      emit('update:currentTime', 0)
      emit('playChange', false)
    })
  },
  { immediate: true },
)

watch(
  () => props.currentTime,
  (time) => {
    const video = videoRef.value
    if (!video) return
    // 阈值收紧：时间轴按帧 timeSec 定位后，过大阈值会造成画面明显滞后
    if (Math.abs(video.currentTime - time) > 0.04) {
      video.currentTime = time
    }
  },
)

watch(contentBox, () => emitContentSize(), { deep: true })

function onTimeUpdate() {
  // 播放中由 rAF 驱动；暂停/seek 仍依赖 timeupdate 兜底
  const video = videoRef.value
  if (!video || !video.paused) return
  emitVideoTime()
}

function onLoadedMetadata() {
  const video = videoRef.value
  if (!video) return
  videoNaturalSize.value = {
    width: video.videoWidth || 0,
    height: video.videoHeight || 0,
  }
  emit('duration', video.duration || props.item?.duration || 0)
  nextTick(() => {
    updateContainerSize()
    emitContentSize()
  })
}

function onPlay() {
  emit('playChange', true)
  startTimeRaf()
}

function onPause() {
  stopTimeRaf()
  emit('playChange', false)
  emitVideoTime()
}

function onEnded() {
  stopTimeRaf()
  emit('playChange', false)
  emitVideoTime()
}

onBeforeUnmount(() => {
  stopTimeRaf()
  if (objectUrl.value) {
    URL.revokeObjectURL(objectUrl.value)
    objectUrl.value = null
  }
  resizeObserver?.disconnect()
  resizeObserver = null
})

defineExpose({
  play() {
    void videoRef.value?.play()
  },
  pause() {
    videoRef.value?.pause()
  },
  get paused() {
    return videoRef.value?.paused ?? true
  },
})
</script>

<template>
  <div ref="previewRootRef" class="preview">
    <video
      v-if="objectUrl"
      ref="videoRef"
      class="preview__video"
      :src="objectUrl"
      playsinline
      @timeupdate="onTimeUpdate"
      @loadedmetadata="onLoadedMetadata"
      @play="onPlay"
      @pause="onPause"
      @ended="onEnded"
    />
    <div v-else class="preview__empty">Select a video to preview</div>

    <!-- 仅在画面尺寸就绪后挂载；按 uid 重建，避免切片后 VDR 内部尺寸残留 -->
    <div
      v-if="objectUrl && modules.length && contentBox.width > 0 && contentBox.height > 0"
      class="preview__overlay-host"
      :style="overlayHostStyle"
    >
      <SelectionOverlayLayer
        :key="item?.uid ?? 'overlay'"
        :modules="modules"
        :active-module-id="activeModuleId"
        :parent-width="contentBox.width"
        :parent-height="contentBox.height"
        @select="emit('selectModule', $event)"
        @remove="emit('removeModule', $event)"
        @change-rect="(id, rect) => emit('changeRect', id, rect)"
      />
    </div>
  </div>
</template>

<style scoped>
.preview {
  position: relative;
  width: 100%;
  max-width: 860px;
  margin: 0 auto;
  aspect-ratio: 16 / 9;
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
  box-shadow: 0 10px 28px rgba(30, 40, 60, 0.12);
}

.preview__video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  background: #fff;
}

.preview__empty {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: #9ca3af;
  font-size: 0.9375rem;
}

.preview__overlay-host {
  position: absolute;
  z-index: 5;
  overflow: hidden;
  pointer-events: none;
}

.preview__overlay-host :deep(.overlay-layer) {
  pointer-events: none;
}

.preview__overlay-host :deep(.overlay-box) {
  pointer-events: auto;
}
</style>
