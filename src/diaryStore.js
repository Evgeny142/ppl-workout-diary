import { openDB } from 'idb'
import { DiaryDataError, diaryFromBackup, normalizeStoredDiary, readLegacyDiary, recoveryMessage } from './diary.js'

const stores = ['state', 'sets']
const conflict = 'Дневник изменился в другой вкладке. Проверьте обновлённые данные и повторите действие.'
export class DiaryConflict extends Error {
  constructor(message = conflict) { super(message) }
}

async function transaction(mode, run) {
  const db = await openDB('ppl-workout-diary', 1, {
    upgrade(db) {
      db.createObjectStore('state')
      // Ascending insertion keys preserve the diary order, including dated legacy sets.
      db.createObjectStore('sets', { autoIncrement: true }).createIndex('id', 'id', { unique: true })
    }
  })
  try {
    const tx = db.transaction(stores, mode)
    const done = tx.done
    done.catch(() => {}) // A failed request and the transaction may reject together.
    try {
      const result = await run(tx.objectStore('state'), tx.objectStore('sets'))
      await done
      return result
    } catch (error) {
      try { tx.abort() } catch { /* Already aborted or completed. */ }
      await done.catch(() => {})
      throw error
    }
  } finally {
    db.close()
  }
}

async function snapshot(meta, sets) {
  const data = { ...meta, workouts: (await sets.getAll()).reverse() }
  try {
    if (!Number.isSafeInteger(meta?.revision) || meta.revision < 1) throw new Error('Invalid diary revision')
    return { ...normalizeStoredDiary(data), revision: meta.revision }
  } catch {
    throw new DiaryDataError(recoveryMessage, JSON.stringify(data))
  }
}

async function replaceDiary(state, sets, diary, revision) {
  const { workouts, ...fields } = diary
  const meta = { ...fields, revision }
  await sets.clear()
  await Promise.all([...workouts].reverse().map(set => sets.add(set)))
  await state.put(meta, 'diary')
  return { ...meta, workouts }
}

// The legacy source is left untouched, even if migration fails halfway.
export function initializeDiary(recovery, damagedSource) {
  return transaction('readwrite', async (state, sets) => {
    const meta = await state.get('diary')
    try {
      if (meta !== undefined || await sets.count() > 0) {
        const current = await snapshot(meta, sets)
        if (recovery) throw new DiaryConflict()
        return current
      }
      const legacy = readLegacyDiary()
      if (recovery) throw new DiaryConflict()
      return replaceDiary(state, sets, legacy, 1)
    } catch (error) {
      if (!recovery || !(error instanceof DiaryDataError) || error.raw !== damagedSource) throw error
      const revision = Number.isSafeInteger(meta?.revision) ? meta.revision + 1 : 1
      return replaceDiary(state, sets, diaryFromBackup(recovery), revision)
    }
  })
}

export function readDiary() {
  return transaction('readonly', async (state, sets) => snapshot(await state.get('diary'), sets))
}

export function writeDiary(action, expectedRevision) {
  return transaction('readwrite', async (state, sets) => {
    const meta = await state.get('diary')
    if (!meta) throw new Error('Diary is unavailable')
    if (action.type !== 'add' && meta.revision !== expectedRevision) throw new DiaryConflict()
    const revision = meta.revision + 1
    switch (action.type) {
      case 'add': {
        const { day, session } = action.set
        if (meta.sessions[day] !== session) throw new DiaryConflict()
        await sets.add(action.set)
        break
      }
      case 'edit':
      case 'delete': {
        const key = await sets.index('id').getKey(action.id)
        if (key === undefined) throw new DiaryConflict()
        if (action.type === 'delete') {
          await sets.delete(key)
        } else {
          const current = await sets.get(key)
          if (current.weight !== action.original.weight || current.reps !== action.original.reps) {
            throw new DiaryConflict('Подход изменился в другой вкладке. Закройте форму и откройте подход заново.')
          }
          await sets.put({ ...current, ...action.patch }, key)
        }
        break
      }
      case 'finish':
        meta.sessions[action.day] = action.session
        break
      case 'program':
        meta.program = action.program
        break
      case 'preferences':
        meta.preferences = action.preferences
        break
      case 'import':
        return replaceDiary(state, sets, diaryFromBackup(action.backup, meta), revision)
      default:
        throw new Error('Unknown diary action')
    }
    meta.revision = revision
    await state.put(meta, 'diary')
    return snapshot(meta, sets)
  })
}
