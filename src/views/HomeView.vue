<script setup lang="ts">
import { useCounterStore } from '@/stores/counter'
import { storeToRefs } from 'pinia'

const counterStore = useCounterStore()
const { count, doubleCount } = storeToRefs(counterStore)
</script>

<template>
  <main class="home">
    <h1>Video Remove Watermarks</h1>
    <p>Vue3 + TypeScript + Vite + Router + Pinia 脚手架已就绪</p>
    <p class="demo">
      Pinia 示例：count = {{ count }}，double = {{ doubleCount }}
    </p>
    <button type="button" @click="counterStore.increment">+1</button>
  </main>
</template>

<style scoped>
.home {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 100svh;
  padding: 24px;
  box-sizing: border-box;
}

h1 {
  margin: 0;
  font-size: 2rem;
  color: #1f2937;
}

p {
  margin: 0;
  color: #6b7280;
}

.demo {
  font-size: 0.95rem;
}

button {
  margin-top: 8px;
  padding: 8px 16px;
  border: 1px solid #d1d5db;
  border-radius: 8px;
  background: #fff;
  color: #111827;
  cursor: pointer;
}

button:hover {
  background: #f9fafb;
}
</style>
