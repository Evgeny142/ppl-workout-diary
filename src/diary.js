import { validateProgram } from './customProgram.js'

const DIARY_KEY = 'ppl-diary'
const WORKOUTS_KEY = 'my-ppl-workouts'
const SESSION_KEY = 'ppl-session'
const SELECTION_KEY = 'ppl-selection'

function isSet(set) {
  if (!set || typeof set !== 'object') return false
  const isNumber = (value) => ['string', 'number'].includes(typeof value) &&
    String(value).trim() !== '' && Number.isFinite(Number(value))

  return (
    ['string', 'number'].includes(typeof set.id) &&
    ['Push', 'Pull', 'Legs'].includes(set.day) &&
    typeof set.exercise === 'string' && set.exercise.trim() !== '' &&
    typeof set.date === 'string' && set.date.trim() !== '' &&
    isNumber(set.weight) && isNumber(set.reps) &&
    (set.session == null || isNumber(set.session))
  )
}

export function parseBackup(value) {
  const data = JSON.parse(value)
  if (Array.isArray(data)) return { workouts: validateWorkouts(data), program: null }
  if (data?.version !== 2) throw new Error('Unsupported backup format')
  return { workouts: validateWorkouts(data.workouts), program: validateProgram(data.program) }
}

function validateWorkouts(data) {
  if (!Array.isArray(data) || !data.every(isSet)) throw new Error('Invalid workout backup')
  return data.map(({ id, day, exercise, date, weight, reps, session }) =>
    ({ id, day, exercise, date, weight, reps, session: session == null ? null : Number(session) })
  )
}

export function readDiary() {
  const diary = { workouts: [], session: Date.now(), program: {}, selection: null, issue: '' }

  try {
    const saved = localStorage.getItem(DIARY_KEY)
    if (saved) {
      const { session, workouts, program } = JSON.parse(saved)
      if (Number.isFinite(session) && session > 0) diary.session = session
      diary.workouts = validateWorkouts(workouts)
      if (program !== undefined) diary.program = validateProgram(program)
    } else {
      const savedSession = Number(localStorage.getItem(SESSION_KEY))
      if (Number.isFinite(savedSession) && savedSession > 0) diary.session = savedSession
      const savedWorkouts = localStorage.getItem(WORKOUTS_KEY)
      if (savedWorkouts) diary.workouts = validateWorkouts(JSON.parse(savedWorkouts))
    }
  } catch {
    diary.issue = 'Не удалось прочитать записи из хранилища браузера.'
  }

  try {
    diary.selection = JSON.parse(localStorage.getItem(SELECTION_KEY))
  } catch {
    // The program can open at its first exercise if the saved selection is unavailable.
  }

  return diary
}

export function saveDiary(workouts, session, program) {
  localStorage.setItem(DIARY_KEY, JSON.stringify({ workouts, session, program }))
}

export function saveSelection(selection) {
  try {
    localStorage.setItem(SELECTION_KEY, JSON.stringify(selection))
  } catch {
    // The diary remains usable if the browser blocks storage.
  }
}

export function downloadBackup(workouts, program) {
  const hasCustomExercises = Object.values(program).some(exercises => exercises.length > 0)
  const data = hasCustomExercises ? { version: 2, workouts, program } : workouts
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `ppl-backup-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
