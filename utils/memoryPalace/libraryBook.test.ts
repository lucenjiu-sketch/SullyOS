import { cropRect, frameSize } from '../../apps/memoryLibrary/crop'
import { describe, expect, it, vi } from 'vitest'
import { AnticipationDB, EventBoxDB, MemoryNodeDB } from './db'
import { boxNotes, directory, readBook, rooms, searchBook, withUpdatedNote } from '../../apps/memoryLibrary/book'

vi.mock('./db', () => ({
  MemoryNodeDB: { getByCharId: vi.fn() },
  EventBoxDB: { getByCharId: vi.fn() },
  AnticipationDB: { getByCharId: vi.fn() },
}))

describe('私人藏书室', () => {
  it('只按角色装订，保留归档片段，跳过旧事件盒中失效或跨角色的引用', async () => {
    const base = { charId:'a', room:'living_room', tags:['海边'], mood:'开心', content:'蓝色的书', importance:3 }
    const notes = [
      {...base, id:'old', createdAt:1, archived:true, importance:8},
      {...base, id:'new', createdAt:2},
      {...base, id:'other', charId:'b', createdAt:3},
    ]
    const box = {charId:'a', liveMemoryIds:['new','gone','other'], archivedMemoryIds:['old'], summaryNodeId:'missing'}
    vi.mocked(MemoryNodeDB.getByCharId).mockResolvedValueOnce(notes as never)
    vi.mocked(EventBoxDB.getByCharId).mockResolvedValueOnce([box,{...box,charId:'b'}] as never)
    vi.mocked(AnticipationDB.getByCharId).mockResolvedValueOnce([{charId:'b'}] as never)
    const book = await readBook('a')
    expect(book.notes.map(n=>n.id)).toEqual(['new','old'])
    expect(book.wishes).toHaveLength(0)
    expect(book.boxes).toHaveLength(1)
    expect(boxNotes(book.boxes[0],book)).toEqual({summary:undefined,live:[notes[1]],archived:[notes[0]]})
    const {titles,totals} = directory(book.notes,'青')
    expect(titles[rooms.indexOf('user_room')]).toBe('青的房间')
    expect(totals).toEqual(['2 / 200','0','0','0','0','0','0'])
    expect(searchBook(book.notes,'海边').map(n=>n.id)).toEqual(['old','new'])
    expect(searchBook(book.notes,'开心')).toHaveLength(2)
    expect(searchBook(book.notes,'')[0].id).toBe('new')
    const edited = {...book.notes[1],createdAt:5,room:'study' as const}
    const next = withUpdatedNote(book,edited)
    expect(next.notes[0]).toBe(edited)
    expect(boxNotes(next.boxes[0],next).archived[0]).toBe(edited)
    expect(directory(next.notes).totals.slice(0,3)).toEqual(['1 / 200','0','1'])
    expect(withUpdatedNote(next,{...edited,charId:'b'})).toBe(next)
    expect(book.notes[0].id).toBe('new')
  })

  it('读取失败保留原始错误，不能当作空书展示', async () => {
    const error = new Error('read interrupted')
    vi.mocked(MemoryNodeDB.getByCharId).mockRejectedValueOnce(error)
    await expect(readBook('a')).rejects.toBe(error)
  })
})

it.each(['character','user','mirror'] as const)('横竖图拖到 %s 边缘也填满画框，重开时裁切一致', slot => {
  for (const [naturalWidth,naturalHeight] of [[1600,400],[400,1600],[500,500]]) {
    const image={naturalWidth,naturalHeight}
    const [w,h]=frameSize(slot)
    for(const zoom of [0,1,1.5,5,10]){
      const rect=cropRect(slot,image,{x:100,y:-100,zoom})
      expect(rect.left).toBeLessThanOrEqual(1e-6)
      expect(rect.top).toBeLessThanOrEqual(1e-6)
      expect(rect.left+rect.width).toBeGreaterThanOrEqual(w-1e-6)
      expect(rect.top+rect.height).toBeGreaterThanOrEqual(h-1e-6)
      expect(cropRect(slot,image,rect)).toEqual(rect)
    }
  }
})
