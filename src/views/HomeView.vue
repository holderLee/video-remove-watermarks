<script setup lang="ts">
import { useVideoDecode } from '@/hooks/useVideoDecode'
const counterStore = useCounterStore()
const { count, doubleCount } = storeToRefs(counterStore)

function handleClick() {
  counterStore.increment()
  ElMessage.success(`当前 count：${count.value}`)
}

const { localFile } = useVideoDecode()
</script>

<template>
  <main class="home">
    <h1>Video Remove Watermarks</h1>
    <p>Vue3 + TypeScript + Vite + Router + Pinia 脚手架已就绪</p>
    <p class="demo">
      Pinia 示例：count = {{ count }}，double = {{ doubleCount }}
    </p>
    <el-button type="primary" @click="handleClick">+1</el-button>

    <el-upload
      :show-file-list="false"
      class="upload-demo"
      :limit="1"
      :before-upload="localFile"
    >
      <el-button type="primary">Click to upload</el-button>

    </el-upload>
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
</style>
