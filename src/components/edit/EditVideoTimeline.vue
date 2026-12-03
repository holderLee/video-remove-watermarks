<script setup lang="ts">
import playIcon from '@/assets/imgs/play.svg'
import pauseIcon from '@/assets/imgs/pause.svg'
import type { VideoTimelineFrame } from '@/types/upload'
import { formatMs } from '@/utils/timeFormat'

/** 多帧超出容器时，单帧最小宽度（触发横向滚动） */
const MIN_FRAME_WIDTH_PX = 48
/** 指针头约 10px，左右各留 8px，保证 translateX(-50%) 后完整落在 rail 内 */
const PLAYHEAD_GUTTER_PX = 8

const props = defineProps<{
  frames: VideoTimelineFrame[]
  currentTime: number
  duration: number
  playing: boolean
}>()

const emit = defineEmits<{
  togglePlay: []
  seek: [time: number]
}>()

const viewportRef = ref<HTMLElement | null>(null)
const trackRef = ref<HTMLElement | null>(null)
const viewportWidth = ref(0)
const scrollLeft = ref(0)
let resizeObserver: ResizeObserver | null = null

/** 内容是否需要比视口更宽（仅此时出现滚动条） */
const needsScroll = computed(() => {
  const count = props.frames.length
  if (!count || viewportWidth.value <= 0) return false
  return count * MIN_FRAME_WIDTH_PX > viewportWidth.value + 0.5
})

/**
 * 轨道宽度：能放下则 100% 铺满（不出现滚动条）；
 * 帧过多才按最小帧宽扩展。
 */
const trackWidthPx = computed(() => {
  const count = props.frames.length
  const viewW = viewportWidth.value
  if (!count) return viewW
  if (!needsScroll.value) return viewW
  return count * MIN_FRAME_WIDTH_PX
})

const trackStyle = computed(() => {
  if (!props.frames.length) return { width: '100%' }
  // 不滚动时用 100%，避免 px 取整比视口宽 1px 撑出滚动条
  if (!needsScroll.value) return { width: '100%' }
  return { width: `${trackWidthPx.value}px` }
})

/** 指针在 track 坐标系中的位置：t=0 左缘，t=duration 右缘 */
const playheadOnTrackPx = computed(() => {
  const width = trackWidthPx.value
  if (!width || !props.duration) return 0
  const ratio = Math.min(Math.max(props.currentTime / props.duration, 0), 1)
  return ratio * width
})

/**
 * 指针挂在 rail 上（不在 overflow 容器内），
 * left = gutter + trackX - scrollLeft，两端半个指针落在 gutter 内完整可见。
 */
const playheadLeftPx = computed(
  () => PLAYHEAD_GUTTER_PX + playheadOnTrackPx.value - scrollLeft.value,
)

function xToTime(xOnTrack: number): number {
  const width = trackWidthPx.value
  if (!width || !props.duration) return 0
  const ratio = Math.min(Math.max(xOnTrack / width, 0), 1)
  return ratio * props.duration
}

function seekFromClientX(clientX: number) {
  const track = trackRef.value
  if (!track || !props.frames.length) return
  const rect = track.getBoundingClientRect()
  emit('seek', xToTime(clientX - rect.left))
}

function onPointerDown(e: PointerEvent) {
  const track = trackRef.value
  if (!track) return
  if (e.pointerType === 'touch') return
  track.setPointerCapture(e.pointerId)
  seekFromClientX(e.clientX)
}

function onPointerMove(e: PointerEvent) {
  const track = trackRef.value
  if (!track || !track.hasPointerCapture(e.pointerId)) return
  seekFromClientX(e.clientX)
}

let touchStartX = 0
let touchStartY = 0
let touchMoved = false

function onTouchStart(e: TouchEvent) {
  const t = e.changedTouches[0]
  if (!t) return
  touchStartX = t.clientX
  touchStartY = t.clientY
  touchMoved = false
}

function onTouchMove(e: TouchEvent) {
  const t = e.changedTouches[0]
  if (!t) return
  if (
    Math.abs(t.clientX - touchStartX) > 8 ||
    Math.abs(t.clientY - touchStartY) > 8
  ) {
    touchMoved = true
  }
}

function onTouchEnd(e: TouchEvent) {
  if (touchMoved) return
  const t = e.changedTouches[0]
  if (!t) return
  seekFromClientX(t.clientX)
}

function onViewportScroll() {
  const el = viewportRef.value
  if (!el) return
  scrollLeft.value = el.scrollLeft
}

function updateViewportWidth() {
  const el = viewportRef.value
  if (!el) return
  // floor 避免亚像素导致 scrollWidth > clientWidth
  viewportWidth.value = Math.floor(el.clientWidth)
  scrollLeft.value = el.scrollLeft
}

onMounted(() => {
  updateViewportWidth()
  const el = viewportRef.value
  if (!el || typeof ResizeObserver === 'undefined') return
  resizeObserver = new ResizeObserver(() => updateViewportWidth())
  resizeObserver.observe(el)
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})

watch(
  () => props.currentTime,
  () => {
    const viewport = viewportRef.value
    if (!viewport || !needsScroll.value) return

    const x = playheadOnTrackPx.value
    const margin = MIN_FRAME_WIDTH_PX
    const left = viewport.scrollLeft
    const right = left + viewport.clientWidth
    if (x < left + margin) {
      viewport.scrollLeft = Math.max(0, x - margin)
    } else if (x > right - margin) {
      viewport.scrollLeft = Math.min(
        Math.max(0, trackWidthPx.value - viewport.clientWidth),
        x - viewport.clientWidth + margin,
      )
    }
    scrollLeft.value = viewport.scrollLeft
  },
)
</script>

<template>
  <div class="timeline">
    <div class="timeline__controls">
      <button
        type="button"
        class="timeline__play"
        :aria-label="playing ? 'Pause' : 'Play'"
        @click="emit('togglePlay')"
      >
        <img
          class="timeline__play-icon"
          :src="playing ? pauseIcon : playIcon"
          alt=""
          draggable="false"
        />
      </button>
      <div class="timeline__time" aria-live="polite">
        <span class="timeline__time-current">{{ formatMs(currentTime) }}</span>
        <span class="timeline__time-sep">/</span>
        <span class="timeline__time-total">{{ formatMs(duration) }}</span>
      </div>
    </div>

    <div class="timeline__divider" aria-hidden="true" />

    <!-- rail：左右 gutter 给指针半宽；指针不在 overflow 内，避免裁切/撑出滚动条 -->
    <div class="timeline__rail">
      <div
        ref="viewportRef"
        class="timeline__viewport"
        :class="{ 'is-scrollable': needsScroll }"
        @scroll="onViewportScroll"
        @touchstart.passive="onTouchStart"
        @touchmove.passive="onTouchMove"
        @touchend="onTouchEnd"
      >
        <div
          ref="trackRef"
          class="timeline__track"
          :class="{ 'is-empty': !frames.length }"
          :style="trackStyle"
          role="slider"
          :aria-valuemin="0"
          :aria-valuemax="duration"
          :aria-valuenow="currentTime"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
        >
          <div class="timeline__frames">
            <img
              v-for="(frame, index) in frames"
              :key="`${index}-${frame.timeSec}-${frame.url.slice(-12)}`"
              class="timeline__frame"
              :src="frame.url"
              alt=""
              draggable="false"
            />
            <div v-if="!frames.length" class="timeline__placeholder">
              Frame strip will appear after video loads
            </div>
          </div>
        </div>
      </div>

      <div
        v-if="frames.length"
        class="timeline__playhead"
        :style="{ left: `${playheadLeftPx}px` }"
        aria-hidden="true"
      >
        <span class="timeline__playhead-head" />
        <span class="timeline__playhead-line" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.timeline {
  width: 100%;
  max-width: 860px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  padding: 10px 16px 12px;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 8px 24px rgba(40, 55, 80, 0.08);
  box-sizing: border-box;
}

.timeline__controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 32px;
}

.timeline__play {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: #2f3542;
  display: grid;
  place-items: center;
  cursor: pointer;
}

.timeline__play:hover {
  background: #3d4556;
}

.timeline__play-icon {
  width: 14px;
  height: 14px;
  display: block;
  filter: brightness(0) invert(1);
}

.timeline__time {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.timeline__time-current {
  font-size: 16px;
  font-weight: 600;
  color: #1f2937;
}

.timeline__time-sep {
  font-size: 0.875rem;
  font-weight: 600;
  color: #9aa3b2;
}

.timeline__time-total {
  font-size: 0.875rem;
  font-weight: 500;
  color: #9aa3b2;
}

.timeline__divider {
  height: 1px;
  margin: 6px 0;
  background: #eef0f4;
}

.timeline__rail {
  position: relative;
  width: 100%;
  margin-top: 2px;
  /* 左右 gutter 与 PLAYHEAD_GUTTER_PX 一致；顶部留给指针头 */
  padding: 10px 8px 0;
  box-sizing: border-box;
  overflow: visible;
}

.timeline__viewport {
  width: 100%;
  overflow-x: hidden;
  overflow-y: hidden;
  display: block;
}

.timeline__viewport.is-scrollable {
  overflow-x: auto;
  scrollbar-width: thin;
  scrollbar-color: #c5cdd8 transparent;
}

.timeline__viewport.is-scrollable::-webkit-scrollbar {
  height: 6px;
}

.timeline__viewport.is-scrollable::-webkit-scrollbar-thumb {
  background: #c5cdd8;
  border-radius: 999px;
}

.timeline__viewport.is-scrollable::-webkit-scrollbar-track {
  background: transparent;
}

.timeline__track {
  position: relative;
  height: 56px;
  border-radius: 8px;
  background: #e5e9f0;
  cursor: ew-resize;
  user-select: none;
  touch-action: pan-x;
  overflow: hidden;
  z-index: 1;
  box-sizing: border-box;
}

.timeline__track.is-empty {
  width: 100%;
  cursor: default;
}

.timeline__frames {
  display: flex;
  height: 100%;
  width: 100%;
  border-radius: 8px;
  overflow: hidden;
  background: #e5e9f0;
}

.timeline__frame {
  flex: 1 0 0;
  width: 0;
  min-width: 0;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
}

.timeline__placeholder {
  width: 100%;
  display: grid;
  place-items: center;
  color: #9aa3b2;
  font-size: 0.75rem;
}

.timeline__playhead {
  position: absolute;
  top: 0;
  /* 线从指针头下方穿过帧条高度 */
  height: calc(10px + 56px);
  width: 12px;
  transform: translate3d(-50%, 0, 0);
  pointer-events: none;
  z-index: 30;
  display: flex;
  flex-direction: column;
  align-items: center;
  will-change: left;
}

.timeline__playhead-head {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: #1f2937;
  flex-shrink: 0;
}

.timeline__playhead-line {
  width: 2px;
  flex: 1;
  background: #1f2937;
}
</style>
