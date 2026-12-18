import type { Scene } from '../core/schema.ts'
import { validateScene } from '../core/validate.ts'

// The chooser and the workspace should show the same title and adjustments.
// The original scene stays in the companion. Edits belong to this tab.
export function restoredScene(key: string, original: Scene): Scene {
  try {
    const saved = sessionStorage.getItem('scene-' + key)
    if (saved) return validateScene(JSON.parse(saved))
  } catch {}
  return structuredClone(original)
}
