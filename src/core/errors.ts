import type { AccessAction } from './account.ts'
export class Problem extends Error {
  action?: AccessAction
  constructor(message: string, action?: AccessAction) {
    super(message)
    this.action = action
  }
}
export class Paused extends Problem {}
