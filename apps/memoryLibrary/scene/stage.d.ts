import type { LibraryFrame } from '../../../types'
export type Page = number | 'all' | 'boxes' | 'search'
export interface Stage {
  dispose(): void
  directory(names: string[], totals: string[]): void
  face(name: string, index: number, image?: HTMLImageElement, large?: boolean): HTMLCanvasElement
  enter(volume: HTMLElement, name: string, index: number, image?: HTMLImageElement): void
  photo(slot:LibraryFrame, canvas?: HTMLCanvasElement): void
  back(): void
}
export function createStage(root: ShadowRoot, events: {
  page(page: Page | null): void
  editPortrait(slot:LibraryFrame):void
  arrived(): void
  returned(): void
  lost(error: unknown): void
  exit(): void
  blocked(): boolean
  home(): void
}): Stage
