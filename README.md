# 视频水印 / 字幕去除工具 — 项目说明文档

> 面向前端本地处理场景的 Vue3 练习项目：在浏览器内完成视频上传、校验、抽帧、预览编辑与选区标注。  
> 文档基于当前代码实现整理，覆盖技术栈、架构、亮点、难点与对应方案。

---

## 1. 项目概述

### 1.1 产品目标

构建一个**纯前端、本地处理**的水印 / 字幕擦除准备工具：

1. **上传页**：拖拽 / 选择多个短视频，完成格式、体积、时长校验与封面预览。
2. **进入编辑前抽帧**：点击「Further Settings」对就绪视频抽取时间轴缩略图。
3. **编辑页**：多视频切换、播放预览、时间轴 scrub、在画面上标注字幕 / 水印透明选区，并配置时间区间参数。

最终「Generate」目前为流程占位（成功提示），真正的擦除渲染可在此选区数据之上继续接入 WebAV / FFmpeg.wasm 等管线。

### 1.2 核心约束（上传拦截）

| 项 | 限制 |
| --- | --- |
| 数量 | 最多 5 个 |
| 格式 | `.mp4` / `.mov` |
| 体积 | ≤ 10MB |
| 时长 | ≤ 360s |

约束集中在 `src/types/upload.ts` 的 `UPLOAD_LIMITS`，由上传页与 Dropzone 文案共同引用，避免前后不一致。

### 1.3 页面与路由

| 路径 | 视图 | 职责 |
| --- | --- | --- |
| `/` | `HomeView` | 上传、列表、抽帧并进入编辑 |
| `/edit` | `EditView` | 预览、时间轴、选区与参数面板 |

路由使用 `vue-router` 懒加载；编辑页若无就绪视频会提示并回退首页。

---

## 2. 技术栈

### 2.1 核心框架

| 技术 | 版本（约） | 用途 |
| --- | --- | --- |
| Vue 3 | ^3.5 | Composition API + `<script setup>` |
| TypeScript | ~6.0 | 类型约束与编辑器体验 |
| Vite | ^8.3 | 开发与构建 |
| Vue Router | ^4.6 | 页面路由 |
| Pinia | ^4.1 | 上传列表与抽帧结果跨页共享 |

### 2.2 UI 与交互

| 技术 | 用途 |
| --- | --- |
| Element Plus | 上传反馈、按钮、进度、消息提示等 |
| `@element-plus/icons-vue` | 图标 |
| `vue-draggable-resizable` | 预览区透明框拖拽 / 缩放 |
| `unplugin-auto-import` / `unplugin-vue-components` | Vue / Pinia / Element Plus 自动导入，减少样板代码 |

### 2.3 音视频与本地存储

| 技术 | 用途 |
| --- | --- |
| `@webav/av-cliper`（MP4Clip） | 浏览器端 MP4 解码、OPFS 预热、后续可扩展处理 |
| `opfs-tools` | Origin Private File System 读写，同内容免重复落盘 |
| `hash-wasm` + Web Worker | 流式全文件 SHA-256，生成稳定 `contentId` |
| 原生 `<video>` + Canvas | 与预览**同一时间基**的时间轴抽帧 |

### 2.4 工程化

- 路径别名：`@` → `src`
- `vue-tsc` 构建前类型检查
- 自动生成 `auto-imports.d.ts` / `components.d.ts` 辅助 TS

---

## 3. 目录结构（精简）

```text
src/
├── views/
│   ├── HomeView.vue          # 上传页
│   └── EditView.vue          # 编辑页（含按视频隔离的选区状态）
├── components/
│   ├── upload/               # Dropzone、缩略图列表、Further Settings
│   └── edit/                 # 预览、时间轴、切换器、参数面板、透明框
├── stores/
│   └── upload.ts             # 视频列表、抽帧、资源释放
├── hooks/
│   └── useVideoDecode.ts     # contentId / OPFS / decoder / 时间轴抓帧
├── utils/
│   ├── contentHash.ts        # Worker 哈希 API
│   ├── uploadValidate.ts     # 格式 / 体积 / 封面预览
│   └── timeFormat.ts         # 时间码格式化
├── workers/
│   └── contentHash.worker.ts # 流式 SHA-256
├── types/
│   ├── upload.ts             # 上传与时间轴帧类型
│   ├── edit.ts               # 选区、contain 坐标系、clamp/scale
│   └── contentHash.ts
└── router/index.ts
```

---

## 4. 主流程说明

```text
选择视频
  → 校验格式 / 体积 / 时长
  → 生成封面 ObjectURL + duration
  → Pinia 列表 ready
  → Further Settings
       → 计算 contentId（Worker 流式哈希）
       → OPFS 按需落盘 + WebAV 解码预热
       → HTMLVideoElement 每秒抓一帧（带 timeSec）
       → 写入 item.frames
  → 进入 /edit
       → 预览播放（rAF 同步时间）
       → 时间轴指针 / seek
       → 按视频 uid 独立维护透明框与参数
```

### 4.1 上传页

- `UploadDropzone`：拖拽与文件选择。
- `processFile`：异步校验 + `readVideoPreview` 取封面与时长。
- `UploadThumbList`：展示状态；抽帧中按钮 loading，并禁用删除 / 继续上传。

### 4.2 抽帧进入编辑

- Store 方法：`extractAllReadyFrames`
- 已有 `frames` + `contentId` 的条目跳过，避免重复抽帧。
- 顺序处理多视频，降低内存峰值；单片结束后 `videoDecoder.dispose`。

### 4.3 编辑页

- **多视频切换**：`EditVideoSwitcher` + `activeUid`。
- **预览**：`EditVideoPreview`（`object-fit: contain` + 透明框宿主对齐真实画面）。
- **时间轴**：`EditVideoTimeline`（帧条铺满 / 可横滑，指针 rail 防裁切）。
- **参数**：`EditParamsPanel` + `SelectionModuleCard`（时长、增删选区）。
- **选区状态**：`EditView` 内 `editByUid[uid]`，每片独立 `modules` / 激活项 / 画面尺寸。

---

## 5. 技术亮点

### 5.1 内容寻址 + OPFS 缓存

- 使用 Worker + `hash-wasm` **流式**计算全文件 SHA-256，得到 `contentId`（如 `sha256:...`）。
- 同内容再次处理时：OPFS 命中则跳过整文件写入，降低大文件内存与 IO。
- `contentId` 同时作为解码器缓存键，便于 `dispose` / `disposeExcept` 精确回收。

### 5.2 时间轴抽帧与预览时间基对齐

早期使用 WebAV `thumbnails(step)` 时，采样时刻基于 MP4 sample/CTS，与 `<video>.currentTime` 可能不一致，出现「指针对准某帧图，预览却是另一画面」的问题。

**现行方案**：时间轴缩略图改为 `HTMLVideoElement` seek + Canvas 抓取，`timeSec` 与预览同一时钟；WebAV 仍用于 OPFS / 解码预热，为后续擦除管线留接口。

### 5.3 object-fit: contain 坐标系

竖屏 9:16 在 16:9 容器中左右留白。透明框不能相对「整块白底容器」，而应相对**实际绘制画面**：

- `getVideoContentBox` 计算内容矩形。
- Overlay 宿主绝对定位到该矩形，并 `overflow: hidden`。
- `clampRect` / `scaleRect` 保证拖拽、缩放、窗口变化后仍在画面内。

### 5.4 播放指针流畅跟随

浏览器 `timeupdate` 频率约 4Hz，指针会「一卡一卡」。播放中用 **`requestAnimationFrame`** 读取 `video.currentTime` 驱动时间轴；暂停 / ended 停掉 rAF，seek 仍有兜底同步。

### 5.5 时间轴交互与布局细节

- 帧少：轨道 `width: 100%` 均分铺满，无左右留白。
- 帧多：按最小帧宽扩展并横向滚动；仅真正超宽时开启 `overflow-x`。
- 指针挂在带 gutter 的 `rail` 上，避免 `translateX(-50%)` 被裁切，也避免撑出假滚动条。
- `t=0` 贴左缘、`t=duration` 贴右缘，符合常见剪辑轨习惯。

### 5.6 多视频选区隔离

透明框与右侧参数**按视频 uid 分桶**存储，切换视频不再共用一组数据；删除上传项时同步清理对应编辑状态。

### 5.7 Blob URL 生命周期管理

封面、时间轴帧均为 `blob:` URL。在 `removeItem` / `clearAll` / 替换列表时统一 `revoke`，避免长时间操作后内存上涨。

### 5.8 工程体验

- Element Plus / Vue API 自动导入，业务文件更干净。
- 类型与校验常量集中，上传限制「一处定义、处处使用」。

---

## 6. 难点与处理方案

### 6.1 短视频抽帧数量爆炸

**现象**：15s 视频抽出近 300 张图。  

**原因**：曾用 `step = duration / MAX(300)`，短片会被「加密采样」逼近上限。  

**方案**：固定 **1 秒 1 帧**；体积过大在上传阶段用 `maxSizeMB` 拦截，从源头控制浏览器端负载。

### 6.2 指针与预览画面错位

**现象**：指针落在某缩略图上，预览内容对不上。  

**原因**：WebAV CTS 时间线与 HTML 媒体时间线不一致；时间轴还曾按 `currentTime/duration` 均分，忽略真实采样时刻。  

**方案**：

1. 时间轴帧改用 `<video>` 抓取并写入 `timeSec`。  
2. 指针位置按时长比例映射整轨（编辑轨惯例）。  
3. 预览 seek 阈值从 0.25s 收紧到约 0.04s，减少滞后。

### 6.3 透明框超出视频画面 / 切视频闪烁变宽

**现象**：竖屏时框跑到左右留白区；切换视频时框突然变宽再缩回。  

**原因**：切视频时 `videoWidth/Height` 短暂为 0，`getVideoContentBox` 曾回退成「整容器」尺寸，选区被错误放大。  

**方案**：

1. 元数据未就绪时内容盒返回 **0 尺寸**，先隐藏 overlay。  
2. `loadedmetadata` 后再挂载宿主，并按 `uid` 重建 VDR。  
3. 渲染与拖拽结束双重 `clampRect`，并设置 VDR `max-width/height` + `parent`。

### 6.4 指针两端被裁切并出现多余滚动条

**现象**：`00:00` / 片尾指针只剩一半；片尾莫名出现横向滚动条。  

**原因**：指针在 `overflow-x: auto` 容器内且 `translateX(-50%)`，溢出既被裁切又增大 `scrollWidth`。  

**方案**：指针提升到外层 `rail`（左右 gutter）；轨道能放下时用 `width: 100%`，只有帧宽总和超过视口才开启滚动。

### 6.5 多视频共享选区数据

**现象**：切换视频后右侧透明框参数仍是上一片的。  

**方案**：`EditView` 使用 `editByUid[uid]` 保存每片的 `modules`、激活项、`previewSize`、是否已初次布局；列表删除时清理对应 key。

### 6.6 大文件哈希卡顿主线程

**方案**：哈希放进 Worker，按 chunk 流式读取 File，主线程只收进度与最终 `contentId`，可配合 AbortSignal 取消。

### 6.7 解码与缩略图内存

**方案**：

- 模块级 `videoDecoder` 单例 + `dispose` / `disposeExcept`。  
- 批量抽帧顺序执行；ObjectURL 交给 Store 持有，decoder 可尽早 dispose。  
- 组件卸载与切视频时停止 rAF、revoke 临时 URL。

---

## 7. 关键模块速查

| 模块 | 职责 |
| --- | --- |
| `stores/upload.ts` | 列表 CRUD、抽帧编排、blob 释放 |
| `hooks/useVideoDecode.ts` | contentId、OPFS、MP4Clip、`extractVideoFrames` / `captureTimelineFrames` |
| `types/edit.ts` | 选区模型、contain 盒、clamp / scale / 默认框 |
| `EditVideoPreview.vue` | 预览、rAF 时间同步、overlay 宿主 |
| `EditVideoTimeline.vue` | 帧轨、指针、seek、滚动策略 |
| `SelectionOverlayLayer.vue` | VDR 透明框 UI 与边界 |
| `EditView.vue` | 编辑编排、按 uid 隔离选区 |

---

## 8. 本地运行

```bash
npm install
npm run dev
```

构建：

```bash
npm run build
npm run preview
```

建议使用支持 WebCodecs / OPFS 的现代 Chromium 内核浏览器进行音视频相关验证。

---

## 9. 已知边界与后续可扩展方向

### 9.1 当前边界

- 「Generate」尚未输出去水印成片，选区与时间参数是后续渲染的输入契约。
- 刷新页面后 Pinia 内存态（File / frames / 选区）会丢失，符合本地临时处理定位。
- 体积 10MB、时长 360s 为演示向限制，可按产品需求调整 `UPLOAD_LIMITS`。

### 9.2 可扩展方向

1. **真正擦除**：基于选区矩形 + 时间区间，用 WebAV 合成或 FFmpeg.wasm 做 inpaint / 模糊 / 裁切覆盖。  
2. **Apply to all**：将当前片选区按比例映射到其他视频（已有 UI 开关，待接业务逻辑）。  
3. **进度与取消**：抽帧 / 哈希支持全局 Abort 与更细粒度进度条。  
4. **持久化草稿**：IndexedDB 保存选区 JSON（不含大 Blob）以便刷新恢复。  
5. **性能**：超长视频时间轴虚拟列表、抽帧 WebWorker / OffscreenCanvas。

---

## 10. 小结

本项目在浏览器端把「上传校验 → 内容寻址缓存 → 与预览对齐的抽帧 → 可编辑时间轴 → contain 坐标系选区 → 多视频状态隔离」串成完整链路。难点集中在**音视频时间基一致性、内存与 Blob 生命周期、布局与 overflow 细节、以及切换视频时的状态机**，均通过可落地的工程方案逐项收敛，为后续真正的去水印渲染打下数据结构与交互基础。

---
