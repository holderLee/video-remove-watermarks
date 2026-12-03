<script setup lang="ts">
import { MagicStick, Plus } from '@element-plus/icons-vue'
import {
  canAddSelection,
  type SelectionModule,
} from '@/types/edit'
import SelectionModuleCard from '@/components/edit/SelectionModuleCard.vue'

const props = defineProps<{
  applyToAll: boolean
  modules: SelectionModule[]
  activeModuleId: string | null
  maxDuration: number
}>()

const emit = defineEmits<{
  'update:applyToAll': [value: boolean]
  add: [kind: SelectionModule['kind']]
  remove: [id: string]
  select: [id: string]
  change: [id: string, patch: Partial<SelectionModule>]
  generate: []
}>()

const subtitleModules = computed(() =>
  props.modules.filter((m) => m.kind === 'subtitle'),
)
const watermarkModules = computed(() =>
  props.modules.filter((m) => m.kind === 'watermark'),
)

/** 展示用序号仍从 1 起；内部 0-based index = 展示序号 - 1 */
function subtitleIndex(id: string) {
  return subtitleModules.value.findIndex((m) => m.id === id) + 1
}

function watermarkIndex(id: string) {
  return watermarkModules.value.findIndex((m) => m.id === id) + 1
}

const canGenerate = computed(() => props.modules.length > 0)
const canAddSubtitle = computed(() =>
  canAddSelection(props.modules, 'subtitle'),
)
const canAddWatermark = computed(() =>
  canAddSelection(props.modules, 'watermark'),
)

function onAdd(kind: SelectionModule['kind']) {
  if (!canAddSelection(props.modules, kind)) return
  emit('add', kind)
}
</script>

<template>
  <aside class="params">
    <header class="params__header">
      <h2 class="params__title">Basic</h2>
    </header>

    <!-- 添加按钮固定，不随模块列表滚动 -->
    <div class="params__adders">
      <button
        type="button"
        class="params__add"
        :disabled="!canAddSubtitle"
        @click="onAdd('subtitle')"
      >
        <el-icon><Plus /></el-icon>
        <span>Subtitle Selection</span>
      </button>
      <button
        type="button"
        class="params__add"
        :disabled="!canAddWatermark"
        @click="onAdd('watermark')"
      >
        <el-icon><Plus /></el-icon>
        <span>Watermark Selection</span>
      </button>
    </div>

    <!-- 仅子模块列表可滚动 -->
    <div class="params__modules">
      <SelectionModuleCard
        v-for="mod in modules"
        :key="mod.id"
        :module="mod"
        :index="mod.kind === 'subtitle' ? subtitleIndex(mod.id) : watermarkIndex(mod.id)"
        :max-duration="maxDuration"
        :active="mod.id === activeModuleId"
        @select="emit('select', $event)"
        @remove="emit('remove', $event)"
        @change="(id, patch) => emit('change', id, patch)"
      />
    </div>

    <footer class="params__footer">
      <el-checkbox
        :model-value="applyToAll"
        @update:model-value="emit('update:applyToAll', Boolean($event))"
      >
        Apply to all videos
      </el-checkbox>
      <el-button
        class="params__generate"
        type="primary"
        :disabled="!canGenerate"
        @click="emit('generate')"
      >
        <el-icon class="params__spark"><MagicStick /></el-icon>
        Generate
      </el-button>
    </footer>
  </aside>
</template>

<style scoped>
.params {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 10px 30px rgba(60, 70, 100, 0.08);
  padding: 16px;
  box-sizing: border-box;
  overflow: hidden;
}

.params__header {
  flex-shrink: 0;
  padding-bottom: 12px;
  margin-bottom: 4px;
  border-bottom: 1px solid #eef0f4;
}

.params__title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: #1f2937;
}

.params__adders {
  flex-shrink: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
  margin-bottom: 12px;
  min-width: 0;
}

.params__add {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  min-width: 0;
  height: 40px;
  padding: 0 8px;
  border-radius: 10px;
  border: 1px solid #e5e7eb;
  color: #4b5563;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.2;
  background: #fff;
  cursor: pointer;
  box-sizing: border-box;
}

.params__add span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.params__add:hover:not(:disabled) {
  border-color: #a78bfa;
  color: #6d28d9;
  background: #f8f5ff;
}

.params__add:disabled {
  border-color: #e5e7eb;
  background: #f3f4f6;
  color: #9ca3af;
  cursor: not-allowed;
}

.params__modules {
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-right: 2px;
  padding-bottom: 12px;
}

.params__footer {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid #eef0f4;
}

.params__generate {
  width: 100%;
  height: 44px !important;
  border: none !important;
  border-radius: 12px !important;
  font-size: 0.975rem !important;
  font-weight: 700 !important;
  background: linear-gradient(90deg, #7c5cff 0%, #9b6cff 100%) !important;
  box-shadow: 0 10px 22px rgba(124, 92, 255, 0.28);
}

.params__generate.is-disabled,
.params__generate:disabled {
  background: #d1d5db !important;
  color: #fff !important;
  box-shadow: none !important;
  cursor: not-allowed;
  opacity: 1;
}

.params__spark {
  margin-right: 6px;
}
</style>
