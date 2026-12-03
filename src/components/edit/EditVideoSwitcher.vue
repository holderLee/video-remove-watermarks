<script setup lang="ts">
import type { UploadVideoItem } from '@/types/upload'

defineProps<{
  items: UploadVideoItem[]
  activeUid: string | null
}>()

const emit = defineEmits<{
  select: [uid: string]
}>()
</script>

<template>
  <div class="switcher" aria-label="Uploaded videos">
    <button
      v-for="(item, index) in items"
      :key="item.uid"
      type="button"
      class="switcher__item"
      :class="{ 'is-active': item.uid === activeUid }"
      @click="emit('select', item.uid)"
    >
      <img
        v-if="item.coverUrl"
        class="switcher__cover"
        :src="item.coverUrl"
        :alt="item.name"
        draggable="false"
      />
      <span class="switcher__label">Original Video {{ index + 1 }}</span>
    </button>
  </div>
</template>

<style scoped>
.switcher {
  display: flex;
  justify-content: center;
  gap: 14px;
  flex-wrap: wrap;
}

.switcher__item {
  position: relative;
  width: 72px;
  height: 72px;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 12px;
  overflow: hidden;
  cursor: pointer;
  background: #d8dee8;
  box-shadow: 0 4px 12px rgba(40, 55, 80, 0.1);
  transition:
    border-color 0.15s ease,
    transform 0.15s ease;
}

.switcher__item:hover {
  transform: translateY(-1px);
}

.switcher__item.is-active {
  border-color: #7c5cff;
}

.switcher__cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.switcher__label {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  padding: 4px 4px 6px;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.62) 0%, transparent 100%);
  color: #fff;
  font-size: 0.5625rem;
  font-weight: 600;
  line-height: 1.2;
  text-align: center;
}
</style>
