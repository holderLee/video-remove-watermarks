<script setup lang="ts">
import { Close } from '@element-plus/icons-vue'
import VueDraggableResizable from 'vue-draggable-resizable'
import { clampRect, type SelectionModule } from '@/types/edit'
import 'vue-draggable-resizable/style.css'

const props = defineProps<{
  modules: SelectionModule[]
  activeModuleId: string | null
  /** 视频画面像素宽，用于 clamp / 展示，防止超出 */
  parentWidth: number
  /** 视频画面像素高 */
  parentHeight: number
}>()

const emit = defineEmits<{
  select: [id: string]
  remove: [id: string]
  changeRect: [
    id: string,
    rect: { x: number; y: number; w: number; h: number },
  ]
}>()

const subtitleModules = computed(() =>
  props.modules.filter((m) => m.kind === 'subtitle'),
)
const watermarkModules = computed(() =>
  props.modules.filter((m) => m.kind === 'watermark'),
)

/** 渲染前再夹紧一层，避免切视频后残留越界宽高闪一下 */
const boundedModules = computed(() => {
  const pw = props.parentWidth
  const ph = props.parentHeight
  if (pw <= 0 || ph <= 0) return []
  return props.modules.map((mod) => ({
    ...mod,
    rect: clampRect(mod.rect, pw, ph),
  }))
})

function labelOf(mod: SelectionModule) {
  if (mod.kind === 'subtitle') {
    const index = subtitleModules.value.findIndex((m) => m.id === mod.id) + 1
    return `subtitle${index}`
  }
  const index = watermarkModules.value.findIndex((m) => m.id === mod.id) + 1
  return `watermarks${index}`
}

function onActivated(id: string) {
  emit('select', id)
}

function emitClamped(
  id: string,
  rect: { x: number; y: number; w: number; h: number },
) {
  emit(
    'changeRect',
    id,
    clampRect(rect, props.parentWidth, props.parentHeight),
  )
}

function onDragStop(id: string, x: number, y: number) {
  const mod = props.modules.find((m) => m.id === id)
  if (!mod) return
  emitClamped(id, { ...mod.rect, x, y })
}

function onResizeStop(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  emitClamped(id, { x, y, w, h })
}
</script>

<template>
  <div class="overlay-layer">
    <VueDraggableResizable
      v-for="mod in boundedModules"
      :key="mod.id"
      class="overlay-box"
      :class="{
        'is-active': mod.id === activeModuleId,
        [`is-${mod.kind}`]: true,
      }"
      :x="mod.rect.x"
      :y="mod.rect.y"
      :w="mod.rect.w"
      :h="mod.rect.h"
      :min-width="40"
      :min-height="28"
      :max-width="Math.max(40, Math.floor(parentWidth))"
      :max-height="Math.max(28, Math.floor(parentHeight))"
      :parent="true"
      :active="mod.id === activeModuleId"
      :prevent-deactivation="true"
      @activated="onActivated(mod.id)"
      @drag-stop="(x: number, y: number) => onDragStop(mod.id, x, y)"
      @resize-stop="
        (x: number, y: number, w: number, h: number) =>
          onResizeStop(mod.id, x, y, w, h)
      "
    >
      <div class="overlay-box__body">
        <span class="overlay-box__label">{{ labelOf(mod) }}</span>
        <button
          type="button"
          class="overlay-box__remove"
          :aria-label="`Remove ${labelOf(mod)}`"
          @mousedown.stop
          @touchstart.stop
          @click.stop="emit('remove', mod.id)"
        >
          <el-icon :size="12"><Close /></el-icon>
        </button>
      </div>
    </VueDraggableResizable>
  </div>
</template>

<style scoped>
.overlay-layer {
  position: absolute;
  inset: 0;
  z-index: 5;
  pointer-events: none;
  overflow: hidden;
}

.overlay-box {
  pointer-events: auto;
  border: 1.5px solid rgba(124, 92, 255, 0.75);
  background: rgba(124, 92, 255, 0.12);
  box-sizing: border-box;
}

.overlay-box.is-watermark {
  border-color: rgba(59, 130, 246, 0.8);
  background: rgba(59, 130, 246, 0.12);
}

.overlay-box.is-active {
  border-color: #7c5cff;
  background: rgba(124, 92, 255, 0.2);
  box-shadow: 0 0 0 1px rgba(124, 92, 255, 0.25);
}

.overlay-box.is-watermark.is-active {
  border-color: #3b82f6;
  background: rgba(59, 130, 246, 0.22);
  box-shadow: 0 0 0 1px rgba(59, 130, 246, 0.28);
}

.overlay-box__body {
  position: relative;
  width: 100%;
  height: 100%;
}

.overlay-box__label {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 2;
  padding: 2px 6px;
  border-bottom-right-radius: 6px;
  background: rgba(31, 41, 55, 0.78);
  color: #fff;
  font-size: 0.6875rem;
  font-weight: 700;
  line-height: 1.3;
  pointer-events: none;
  user-select: none;
}

.overlay-box__remove {
  position: absolute;
  top: 2px;
  right: 2px;
  z-index: 3;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  display: grid;
  place-items: center;
  cursor: pointer;
}

.overlay-box__remove:hover {
  background: rgba(0, 0, 0, 0.75);
}

.overlay-box :deep(.handle) {
  width: 8px;
  height: 8px;
  background: #fff;
  border: 1px solid #7c5cff;
  box-sizing: border-box;
}

.overlay-box.is-watermark :deep(.handle) {
  border-color: #3b82f6;
}
</style>
