// Public shape of a single playback read. Never send a provider request,
// model text, arbitrary URL, script, audio-device ID or credential to a tab.
export type Dimensions = { width: number; height: number }
export type VideoInfo = Dimensions & { duration_seconds: number; source_fps: number; has_audio: boolean }
export type ReadStep =
  | { type: 'metadata' }
  | {
      type: 'frames'
      times: number[]
      size: Dimensions
      crop: Dimensions & { x: number; y: number }
      source: Dimensions
      survey?: true
    }
  | { type: 'audio'; start: number; end: number; survey?: true }
export const sampleRate = 16000
export const maxAudioSeconds = 9
export const maxPixels = 1920 * 1080
export const maxBatch = 4
export function validStep(s: ReadStep, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) return false
  if (s.type === 'metadata') return true
  if (s.survey !== undefined && s.survey !== true) return false
  if (s.type === 'audio')
    return (
      Number.isFinite(s.start) &&
      s.start >= 0 &&
      s.end <= duration + 0.02 &&
      s.end > s.start &&
      s.end - s.start <= maxAudioSeconds + 0.001
    )
  if (s.type !== 'frames') return false
  const { size, crop, source, times } = s
  return (
    times.length > 0 &&
    times.length <= maxBatch &&
    times.every((t, i) => Number.isFinite(t) && t >= 0 && t < duration && (!i || t > times[i - 1])) &&
    [size, crop, source].every(
      (d) =>
        d &&
        Number.isInteger(d.width) &&
        Number.isInteger(d.height) &&
        d.width > 0 &&
        d.height > 0 &&
        d.width <= 8192 &&
        d.height <= 8192,
    ) &&
    size.width * size.height <= maxPixels &&
    Number.isInteger(crop.x) &&
    crop.x >= 0 &&
    Number.isInteger(crop.y) &&
    crop.y >= 0 &&
    crop.x + crop.width <= source.width &&
    crop.y + crop.height <= source.height
  )
}
