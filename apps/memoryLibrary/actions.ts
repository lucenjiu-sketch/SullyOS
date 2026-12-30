import type { PartialDateDraft } from '../../utils/memoryPalace/memoryDateEdit'
import type { LibraryFailure } from '../../utils/analytics'
import type { Book } from './book'
import type { Anticipation, EventBox, MemoryNode, MemoryRoom } from '../../utils/memoryPalace/types'
import type { CharacterProfile } from '../../types'

export type EditDraft = Pick<MemoryNode,'content'|'room'|'mood'|'importance'> & {
  tags:string
  date:PartialDateDraft
}

export interface LibraryActions {
  ready(): void
  exit(): void
  select(id: string): void
  returned(): void
  card(id: string): void
  global(): void
  settings(): void
  home(): void
  detail(n: MemoryNode): void
  saveMemory(node:MemoryNode, draft:EditDraft): Promise<MemoryNode>
  manage(page: MemoryRoom|'all'|'boxes', book:Book, expanded?:{box:EventBox; members:{summary:MemoryNode|null; live:MemoryNode[]; archived:MemoryNode[]}}): void
  saveBox(box: EventBox, name:string, tags:string): Promise<boolean>
  saveWish(wish: Anticipation, text: string): Promise<boolean>
  deleteWish(wish: Anticipation): Promise<boolean>
  failure(reason: LibraryFailure): void
}
export type LibraryProps = {
  active:boolean
  cardPanel?: React.ReactNode
  leaving:boolean
  actions:LibraryActions
  characters:CharacterProfile[]
  group:string
  onGroup:(id:string)=>void
}
