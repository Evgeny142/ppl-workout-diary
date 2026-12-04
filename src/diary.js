import { parseReps, validateProgram } from './customProgram.js'

const DIARY_KEY = 'ppl-diary'
const WORKOUTS_KEY = 'my-ppl-workouts'
const SESSION_KEY = 'ppl-session'
const SELECTION_KEY = 'ppl-selection'

export const WEIGHT_STEPS = [0.5, 1, 2.5, 5]
const DAYS = ['Push', 'Pull', 'Legs']

export function normalizePreferences(value) {
  const step = WEIGHT_STEPS.includes(value?.step) ? value.step : 2.5
  const order = {}
  const overrides = {}
  for (const day of DAYS) {
    if (Array.isArray(value?.order?.[day])) {
      order[day] = [...new Set(value.order[day].filter(name => typeof name === 'string'))]
    }
    const items = value?.overrides?.[day]
    if (items && typeof items === 'object' && !Array.isArray(items)) {
      overrides[day] = Object.fromEntries(Object.entries(items).filter(([, item]) =>
        item && Number.isInteger(item.sets) && item.sets >= 1 && item.sets <= 30 &&
        typeof item.reps === 'string' && parseReps(item.reps) &&
        Number.isInteger(item.restMax) && item.restMax >= 1 && item.restMax <= 3600
      ))
    }
  }
  return { step, order, overrides }
}

export function normalizeSessions(value, fallback) {
  return Object.fromEntries(DAYS.map(day => [day, Number.isFinite(value?.[day]) && value[day] > 0 ? value[day] : fallback]))
}

export function readTimer() {
  try {
    const value = Number(localStorage.getItem('ppl-rest-end'))
    return Number.isFinite(value) && value > Date.now() ? value : null
  } catch { return null }
}

export function saveTimer(endTime) {
  try {
    if (endTime) localStorage.setItem('ppl-rest-end', String(endTime))
    else localStorage.removeItem('ppl-rest-end')
  } catch { /* Timer still works in memory. */ }
}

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

export class DiaryDataError extends Error {
  constructor(message, raw) {
    super(message)
    this.raw = raw
  }
}

export function parseBackup(value, { recovery = false } = {}) {
  const data = JSON.parse(value)
  if (Array.isArray(data)) return { workouts: validateWorkouts(data, true), program: null }
  if (recovery && data && !Object.hasOwn(data, 'version') && Array.isArray(data.workouts)) {
    return normalizeStoredDiary(data)
  }
  if (data?.version !== 2 && data?.version !== 3) throw new Error('Unsupported backup format')
  return {
    workouts: validateWorkouts(data.workouts, true),
    program: validateProgram(data.program),
    ...(data.version === 3 ? {
      preferences: normalizePreferences(data.preferences),
      sessions: normalizeSessions(data.sessions, Date.now())
    } : {})
  }
}

function validateWorkouts(data, strict = false) {
  if (!Array.isArray(data) || !data.every(isSet)) throw new Error('Invalid workout backup')
  if (strict && data.some(set => Number(set.weight) < 0 || !Number.isInteger(Number(set.reps)) || Number(set.reps) < 1)) {
    throw new Error('Invalid set values')
  }
  const ids = new Set(data.map(set => String(set.id)))
  if (ids.size !== data.length) throw new DiaryDataError('В дневнике повторяются идентификаторы подходов.')
  return data.map(({ id, day, exercise, date, weight, reps, session, timestamp }) =>
    ({ id: String(id), day, exercise, date, weight, reps, session: session == null ? null : Number(session),
      ...(Number.isFinite(timestamp) && timestamp > 0 ? { timestamp } : {}) }))
}

export function diaryFromBackup(backup, previous = {}) {
  const session = previous.session ?? Date.now()
  return {
    session,
    workouts: backup.workouts,
    program: backup.program ?? previous.program ?? {},
    preferences: backup.preferences ?? previous.preferences ?? normalizePreferences(),
    sessions: backup.sessions ?? normalizeSessions(null, Date.now())
  }
}

export function normalizeStoredDiary(data) {
  const session = Number.isFinite(data.session) && data.session > 0 ? data.session : Date.now()
  return {
    session,
    workouts: validateWorkouts(data.workouts),
    program: data.program === undefined ? {} : validateProgram(data.program),
    preferences: normalizePreferences(data.preferences),
    sessions: normalizeSessions(data.sessions, session)
  }
}

export const recoveryMessage = 'Не удалось прочитать дневник. Скачайте исходные данные для восстановления или загрузите исправную JSON-копию.'

export function readLegacyDiary() {
  const saved = localStorage.getItem(DIARY_KEY)
  const raw = saved ?? localStorage.getItem(WORKOUTS_KEY)
  const savedSession = saved === null ? Number(localStorage.getItem(SESSION_KEY)) : null
  try {
    const data = saved !== null ? JSON.parse(saved) : { session: savedSession, workouts: raw === null ? [] : JSON.parse(raw) }
    return normalizeStoredDiary(data)
  } catch {
    throw new DiaryDataError(recoveryMessage, raw)
  }
}

export function readSelection() {
  try {
    return JSON.parse(localStorage.getItem(SELECTION_KEY))
  } catch { return null }
}

export function saveSelection(selection) {
  try {
    localStorage.setItem(SELECTION_KEY, JSON.stringify(selection))
  } catch {
    // The diary remains usable if the browser blocks storage.
  }
}

export function downloadBackup(workouts, program, preferences, sessions) {
  const data = { version: 3, workouts, program, preferences, sessions }
  downloadJson(JSON.stringify(data, null, 2), `ppl-backup-${new Date().toISOString().slice(0, 10)}.json`)
}

export function downloadJson(text, filename) {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
