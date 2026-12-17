import { alignBasis } from '../core/orientation.ts'
import type { Scene } from '../core/schema.ts'
export async function align(s: Scene, frame: string) {
  if (s.kind !== 'matrix' || !frame.startsWith('data:image/jpeg;base64,')) return
  const image = new Image()
  image.src = frame
  await image.decode()
  const canvas = document.createElement('canvas')
  const w = (canvas.width = 480),
    h = (canvas.height = Math.round((w * image.height) / image.width))
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0, w, h)
  return alignBasis(s, w, h, context.getImageData(0, 0, w, h).data)
}
