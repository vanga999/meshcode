import { createContext, useContext } from 'react'
export const Language = createContext(false)
const labels: Record<string, string> = {
  'Change image': '更换图片',
  'Choose image': '选择图片',
  Remove: '移除',
  'PNG, JPEG, or WebP up to 10 MB': 'PNG、JPEG 或 WebP，最大 10 MB',
  'Reset crop': '重置裁剪',
  Zoom: '缩放',
  'Avatar crop preview': '头像裁剪预览',
  'Drag the image or use the arrow keys to reposition it.': '拖动图片或按方向键调整位置。',
  'Choose a PNG, JPEG, or WebP image.': '请选择 PNG、JPEG 或 WebP 图片。',
  'Choose an image up to 10 MB.': '请选择 10 MB 以内的图片。',
  'This image could not be opened.': '无法打开图片。',
}
export function useText() {
  const cn = useContext(Language)
  return (en: string, zh?: string) => (cn ? (zh ?? labels[en] ?? en) : en)
}
export function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
export function store(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value))
}
export const errorText = (e: unknown) => String(e).replace(/^.*Error: /, '')
