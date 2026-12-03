/** 擦除选区类型：字幕 / 水印 */
export type SelectionKind = 'subtitle' | 'watermark'

/** 字幕 + 水印透明框合计上限 */
export const MAX_SELECTION_MODULES = 10

/** 单一类型（字幕或水印）上限；可用 index 为 0~4 */
export const MAX_SELECTION_PER_KIND = 5

/** 预览区透明框矩形（相对「实际视频画面」像素） */
export interface SelectionRect {
  x: number
  y: number
  w: number
  h: number
}

/** 单条字幕或水印选区 */
export interface SelectionModule {
  id: string
  kind: SelectionKind
  /** 起始秒 */
  startSec: number
  /** 结束秒 */
  endSec: number
  /** 视频上的可拖拽遮罩框 */
  rect: SelectionRect
}

export interface EditSessionState {
  applyToAll: boolean
  activeModuleId: string | null
  modules: SelectionModule[]
}

/** object-fit: contain 下，视频实际绘制区域（相对容器） */
export interface VideoContentBox {
  x: number
  y: number
  width: number
  height: number
}

const DEFAULT_SIZE = {
  subtitle: { w: 280, h: 48 },
  watermark: { w: 160, h: 64 },
} as const

/**
 * 计算 object-fit:contain 时视频内容在容器内的实际矩形。
 * 竖屏 9:16 会在左右留白，透明框应限制在返回的 width/height 内。
 */
export function getVideoContentBox(
  containerW: number,
  containerH: number,
  videoW: number,
  videoH: number,
): VideoContentBox {
  if (containerW <= 0 || containerH <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 }
  }
  /**
   * 视频元数据未就绪时不要回退成「整容器」。
   * 否则竖屏切换瞬间宿主会拉满 16:9，透明框被放大后再缩回，出现闪烁/越界。
   */
  if (videoW <= 0 || videoH <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 }
  }

  const containerRatio = containerW / containerH
  const videoRatio = videoW / videoH

  if (videoRatio > containerRatio) {
    // 视频更宽：上下留白
    const height = containerW / videoRatio
    return {
      x: 0,
      y: (containerH - height) / 2,
      width: containerW,
      height,
    }
  }

  // 视频更高（如 9:16）：左右留白
  const width = containerH * videoRatio
  return {
    x: (containerW - width) / 2,
    y: 0,
    width,
    height: containerH,
  }
}

/** 将矩形限制在视频画面内，并保证最小宽高 */
export function clampRect(
  rect: SelectionRect,
  contentW: number,
  contentH: number,
): SelectionRect {
  const maxW = Math.max(40, contentW)
  const maxH = Math.max(28, contentH)
  const w = Math.min(Math.max(40, Math.round(rect.w)), maxW)
  const h = Math.min(Math.max(28, Math.round(rect.h)), maxH)
  const x = Math.min(Math.max(0, Math.round(rect.x)), Math.max(0, contentW - w))
  const y = Math.min(Math.max(0, Math.round(rect.y)), Math.max(0, contentH - h))
  return { x, y, w, h }
}

/**
 * 视频画面尺寸变化时，按宽高比例缩放选区，保持相对位置。
 */
export function scaleRect(
  rect: SelectionRect,
  fromW: number,
  fromH: number,
  toW: number,
  toH: number,
): SelectionRect {
  if (fromW <= 0 || fromH <= 0 || toW <= 0 || toH <= 0) {
    return { ...rect }
  }
  const sx = toW / fromW
  const sy = toH / fromH
  return clampRect(
    {
      x: rect.x * sx,
      y: rect.y * sy,
      w: rect.w * sx,
      h: rect.h * sy,
    },
    toW,
    toH,
  )
}

/**
 * 新建模块时的默认框：水平居中，贴在视频画面正下方。
 * @param index 同类型 0-based 序号（0~4）
 */
export function createDefaultRect(
  kind: SelectionKind,
  index: number,
  contentW = 860,
  contentH = 484,
): SelectionRect {
  const { w, h } = DEFAULT_SIZE[kind]
  const boxW = Math.min(w, Math.max(40, contentW - 16))
  const boxH = Math.min(h, Math.max(28, contentH - 16))
  const offsetY = (index % 5) * 12
  const x = Math.round((contentW - boxW) / 2)
  const y = Math.max(8, Math.round(contentH - boxH - 16 - offsetY))
  return clampRect({ x, y, w: boxW, h: boxH }, contentW, contentH)
}

export function canAddSelection(
  modules: SelectionModule[],
  kind: SelectionKind,
): boolean {
  if (modules.length >= MAX_SELECTION_MODULES) return false
  const kindCount = modules.filter((m) => m.kind === kind).length
  return kindCount < MAX_SELECTION_PER_KIND
}
