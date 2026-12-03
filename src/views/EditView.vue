<script setup lang="ts">
import { ArrowLeft } from '@element-plus/icons-vue'
import { useRouter } from 'vue-router'
import EditParamsPanel from '@/components/edit/EditParamsPanel.vue'
import EditVideoPreview from '@/components/edit/EditVideoPreview.vue'
import EditVideoSwitcher from '@/components/edit/EditVideoSwitcher.vue'
import EditVideoTimeline from '@/components/edit/EditVideoTimeline.vue'
import { useUploadStore } from '@/stores/upload'
import {
  canAddSelection,
  clampRect,
  createDefaultRect,
  MAX_SELECTION_MODULES,
  MAX_SELECTION_PER_KIND,
  scaleRect,
  type SelectionKind,
  type SelectionModule,
  type SelectionRect,
} from '@/types/edit'
import type { VideoTimelineFrame } from '@/types/upload'

const router = useRouter()
const uploadStore = useUploadStore()
const { readyItems, activeItem, activeUid } = storeToRefs(uploadStore)

const previewRef = ref<InstanceType<typeof EditVideoPreview> | null>(null)
const currentTime = ref(0)
const duration = ref(0)
const playing = ref(false)
const frames = ref<VideoTimelineFrame[]>([])

const applyToAll = ref(false)
/** 实际视频画面尺寸（object-fit:contain 后的内容区）；0 表示尚未就绪 */
const previewSize = ref({ width: 0, height: 0 })
const initialRectsLaidOut = ref(false)
const modules = ref<SelectionModule[]>([
  {
    id: createId(),
    kind: 'subtitle',
    startSec: 0,
    endSec: 10,
    rect: createDefaultRect('subtitle', 0),
  },
  {
    id: createId(),
    kind: 'watermark',
    startSec: 0,
    endSec: 15,
    rect: createDefaultRect('watermark', 0),
  },
])
const activeModuleId = ref<string | null>(modules.value[0]?.id ?? null)

/** 按真实预览尺寸，把框放到视频容器正下方居中 */
function layoutModuleRectsToBottom() {
  const { width, height } = previewSize.value
  if (width <= 0 || height <= 0) return
  const kindCounter: Record<SelectionKind, number> = {
    subtitle: 0,
    watermark: 0,
  }
  for (const mod of modules.value) {
    const index = kindCounter[mod.kind]
    mod.rect = createDefaultRect(mod.kind, index, width, height)
    kindCounter[mod.kind] += 1
  }
}

/** 窗口缩放时，透明框按预览区宽高比例同步缩放，避免掉出视频 */
function scaleModuleRects(
  from: { width: number; height: number },
  to: { width: number; height: number },
) {
  if (from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0) {
    return
  }
  if (from.width === to.width && from.height === to.height) return

  for (const mod of modules.value) {
    mod.rect = scaleRect(
      mod.rect,
      from.width,
      from.height,
      to.width,
      to.height,
    )
  }
}

function onPreviewContentSize(size: { width: number; height: number }) {
  const prev = { ...previewSize.value }
  const next = {
    width: Math.round(size.width),
    height: Math.round(size.height),
  }
  // 忽略未就绪的 0 尺寸，避免切视频中间态触发错误缩放
  if (next.width <= 0 || next.height <= 0) return
  if (
    Math.abs(prev.width - next.width) < 1 &&
    Math.abs(prev.height - next.height) < 1
  ) {
    return
  }

  previewSize.value = next

  if (!initialRectsLaidOut.value) {
    layoutModuleRectsToBottom()
    initialRectsLaidOut.value = true
    return
  }

  // 仅在「上一帧也是有效画面尺寸」时比例缩放，否则只做 clamp，防止被错误放大
  if (prev.width > 0 && prev.height > 0) {
    scaleModuleRects(prev, next)
  } else {
    for (const mod of modules.value) {
      mod.rect = clampRect(mod.rect, next.width, next.height)
    }
  }
}

watch(
  readyItems,
  (list) => {
    if (!list.length) {
      ElMessage.warning('Please upload videos first')
      void router.replace('/')
    }
  },
  { immediate: true },
)

watch(
  () => activeItem.value?.uid,
  () => {
    currentTime.value = 0
    playing.value = false
    duration.value = activeItem.value?.duration ?? 0
    rebuildFrames()
  },
  { immediate: true },
)

function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function rebuildFrames() {
  const extracted = activeItem.value?.frames
  if (extracted?.length) {
    frames.value = extracted
    return
  }
  // 抽帧尚未完成时的兜底：用封面铺时间轴（无精确 timeSec）
  const cover = activeItem.value?.coverUrl
  const durationSec = activeItem.value?.duration ?? 0
  if (!cover) {
    frames.value = []
    return
  }
  const count = 18
  frames.value = Array.from({ length: count }, (_, index) => ({
    url: cover,
    timeSec:
      count <= 1 || durationSec <= 0
        ? 0
        : (index / (count - 1)) * durationSec,
  }))
}

function onSelectVideo(uid: string) {
  uploadStore.setActive(uid)
}

function onTogglePlay() {
  const preview = previewRef.value
  if (!preview) return
  if (preview.paused) preview.play()
  else preview.pause()
}

function onSeek(time: number) {
  currentTime.value = time
}

function onDuration(sec: number) {
  duration.value = sec
  modules.value = modules.value.map((mod) => ({
    ...mod,
    endSec: Math.min(mod.endSec, sec || mod.endSec),
  }))
}

function addModule(kind: SelectionKind) {
  if (!canAddSelection(modules.value, kind)) {
    const kindCount = modules.value.filter((m) => m.kind === kind).length
    if (kindCount >= MAX_SELECTION_PER_KIND) {
      ElMessage.warning(
        `Maximum ${MAX_SELECTION_PER_KIND} ${kind} selections allowed (index 0-${MAX_SELECTION_PER_KIND - 1})`,
      )
    } else {
      ElMessage.warning(`Maximum ${MAX_SELECTION_MODULES} selections allowed`)
    }
    return
  }
  const end = Math.min(duration.value || 10, kind === 'subtitle' ? 10 : 15)
  // sameKindCount 即新项的 0-based index（0~4）
  const sameKindCount = modules.value.filter((m) => m.kind === kind).length
  const next: SelectionModule = {
    id: createId(),
    kind,
    startSec: 0,
    endSec: end || 10,
    rect: createDefaultRect(
      kind,
      sameKindCount,
      previewSize.value.width,
      previewSize.value.height,
    ),
  }
  modules.value.push(next)
  activeModuleId.value = next.id
}

function removeModule(id: string) {
  modules.value = modules.value.filter((mod) => mod.id !== id)
  if (activeModuleId.value === id) {
    activeModuleId.value = modules.value[0]?.id ?? null
  }
}

function selectModule(id: string) {
  activeModuleId.value = id
}

function changeModule(id: string, patch: Partial<SelectionModule>) {
  const target = modules.value.find((mod) => mod.id === id)
  if (!target) return
  Object.assign(target, patch)
}

function changeRect(id: string, rect: SelectionRect) {
  const target = modules.value.find((mod) => mod.id === id)
  if (!target) return
  target.rect = clampRect(
    rect,
    previewSize.value.width,
    previewSize.value.height,
  )
}

function onGenerate() {
  if (!modules.value.length) return
  ElMessage.success(
    `Ready to generate · ${modules.value.length} selection(s) · ${readyItems.value.length} video(s)`,
  )
}

function goBackToUpload() {
  void router.push('/')
}
</script>

<template>
  <main class="edit-page">
    <button
      type="button"
      class="edit-page__back"
      aria-label="Back to upload"
      @click="goBackToUpload"
    >
      <el-icon :size="16"><ArrowLeft /></el-icon>
      <span>Back</span>
    </button>

    <div class="edit-page__main">
      <section class="edit-page__stage">
        <div class="edit-page__switcher">
          <EditVideoSwitcher
            :items="readyItems"
            :active-uid="activeUid"
            @select="onSelectVideo"
          />
        </div>

        <EditVideoPreview
          ref="previewRef"
          :item="activeItem"
          :current-time="currentTime"
          :modules="modules"
          :active-module-id="activeModuleId"
          @update:current-time="currentTime = $event"
          @duration="onDuration"
          @play-change="playing = $event"
          @select-module="selectModule"
          @remove-module="removeModule"
          @change-rect="changeRect"
          @content-size="onPreviewContentSize"
        />

        <EditVideoTimeline
          :frames="frames"
          :current-time="currentTime"
          :duration="duration"
          :playing="playing"
          @toggle-play="onTogglePlay"
          @seek="onSeek"
        />
      </section>

      <EditParamsPanel
        class="edit-page__params"
        v-model:apply-to-all="applyToAll"
        :modules="modules"
        :active-module-id="activeModuleId"
        :max-duration="duration"
        @add="addModule"
        @remove="removeModule"
        @select="selectModule"
        @change="changeModule"
        @generate="onGenerate"
      />
    </div>
  </main>
</template>

<style scoped>
.edit-page {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 100svh;
  padding: 56px 24px 24px;
  box-sizing: border-box;
  background:
    radial-gradient(1000px 480px at 30% -8%, #ebe7ff 0%, transparent 55%),
    linear-gradient(180deg, #f4f2fb 0%, #f7f8fc 48%, #eef1f7 100%);
}

.edit-page__back {
  position: absolute;
  top: 16px;
  left: 20px;
  z-index: 10;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid #e5e7eb;
  border-radius: 999px;
  background: #fff;
  color: #374151;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(40, 55, 80, 0.08);
}

.edit-page__back:hover {
  border-color: #c4b5fd;
  color: #6d28d9;
  background: #faf8ff;
}

.edit-page__main {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 360px);
  gap: 20px;
  align-items: start;
  flex: 1;
  min-height: 0;
}

.edit-page__stage {
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 18px;
  min-width: 0;
}

.edit-page__switcher {
  display: flex;
  justify-content: center;
  flex-shrink: 0;
}

.edit-page__params {
  min-width: 0;
  align-self: start;
  min-height: calc(100svh - 80px);
  max-height: calc(100svh - 80px);
}

@media (max-width: 1100px) {
  .edit-page__main {
    grid-template-columns: 1fr;
  }

  .edit-page__params {
    min-height: auto;
    max-height: none;
  }
}
</style>
