import { AnticipationDB, EventBoxDB, MemoryNodeDB } from '../../utils/memoryPalace/db'
import { getRoomLabel, ROOM_CONFIGS, type EventBox, type MemoryNode, type MemoryRoom } from '../../utils/memoryPalace/types'
import { matchesSearch } from '../../utils/textSearch'

export const rooms: MemoryRoom[] = ['living_room','bedroom','study','user_room','self_room','attic','windowsill']
export const dateText = (stamp: number) => new Date(stamp).toLocaleDateString('zh-CN', {year:'numeric',month:'long',day:'numeric'})

export async function readBook(id: string) {
  const [nodes, boxes, wishes] = await Promise.all([
    MemoryNodeDB.getByCharId(id), EventBoxDB.getByCharId(id), AnticipationDB.getByCharId(id)
  ])
  const notes = nodes.filter(n => n.charId === id).sort((a,b) => b.createdAt-a.createdAt)
  const byId = new Map<string,MemoryNode>()
  for (const n of notes) byId.set(n.id,n)
  return {
    id, notes, byId,
    boxes: boxes.filter(b => b.charId === id).sort((a,b) => b.updatedAt-a.updatedAt),
    wishes: wishes.filter(w => w.charId === id),
  }
}
export type Book = Awaited<ReturnType<typeof readBook>>

export function withUpdatedNote(book:Book, updated:MemoryNode):Book {
  if (updated.charId !== book.id || !book.byId.has(updated.id)) return book
  const byId = new Map(book.byId)
  byId.set(updated.id,updated)
  const notes = book.notes.map(n => n.id===updated.id ? updated : n)
  if (book.byId.get(updated.id)?.createdAt !== updated.createdAt) notes.sort((a,b)=>b.createdAt-a.createdAt)
  return {...book,byId,notes}
}

export function directory(notes: MemoryNode[], user?: string) {
  const sizes = new Map<MemoryRoom,number>()
  for (const n of notes) sizes.set(n.room, (sizes.get(n.room) ?? 0)+1)
  return {
    titles: rooms.map(r => getRoomLabel(r,user)),
    totals: rooms.map(r => String(sizes.get(r) ?? 0) + (ROOM_CONFIGS[r].capacity ? ' / '+ROOM_CONFIGS[r].capacity : ''))
  }
}

export function boxNotes(box: EventBox, book: Book) {
  const lookup = (ids: string[]) => ids.map(id => book.byId.get(id)).filter((n): n is MemoryNode => !!n)
  return {summary: box.summaryNodeId ? book.byId.get(box.summaryNodeId) : undefined,
    live: lookup(box.liveMemoryIds), archived: lookup(box.archivedMemoryIds)}
}

export function searchBook(notes: MemoryNode[], query: string) {
  if (!query.trim()) return notes.slice(0,5)
  return notes.filter(n => matchesSearch([n.content,...n.tags,n.mood].join(' '),query))
    .sort((a,b)=>b.importance-a.importance)
}
