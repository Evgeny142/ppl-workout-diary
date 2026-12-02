import { PROGRAM } from './program.js'

const rangePattern = /^([1-9]\d{0,2})(?:\s*[-–]\s*([1-9]\d{0,2}))?$/

function exerciseNameKey(name) {
  return name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru-RU')
}

export function parseReps(value) {
  const match = rangePattern.exec(value.trim())
  if (!match) return ''
  const [, start, end] = match
  if (end && Number(end) < Number(start)) return ''
  return end && end !== start ? `${start}–${end}` : start
}

function validExercise(exercise) {
  return exercise &&
    typeof exercise.name === 'string' && exercise.name.trim() !== '' && exercise.name.length <= 100 &&
    Number.isInteger(exercise.sets) && exercise.sets >= 1 && exercise.sets <= 30 &&
    typeof exercise.reps === 'string' && Boolean(parseReps(exercise.reps)) &&
    Number.isInteger(exercise.restMax) && exercise.restMax >= 1 && exercise.restMax <= 3600 &&
    typeof exercise.active === 'boolean'
}

export function validateProgram(program) {
  if (!program || typeof program !== 'object' || Array.isArray(program)) throw new Error('Invalid custom program')

  return Object.fromEntries(Object.entries(program).map(([day, exercises]) => {
    if (!Object.hasOwn(PROGRAM, day) || !Array.isArray(exercises)) throw new Error('Invalid program day')

    const baseNames = new Set(PROGRAM[day].map(exercise => exercise.name))
    const names = new Set([...baseNames].map(exerciseNameKey))
    // Older backups may contain alternatives for this retired Pull exercise.
    if (day === 'Pull') baseNames.add('Face pull')
    const activeBases = new Set()

    const custom = exercises.map(exercise => {
      if (!validExercise(exercise)) throw new Error('Invalid custom exercise')
      const { name, sets, reps, restMax, base, active } = exercise
      const key = exerciseNameKey(name)
      if (names.has(key) || (base !== null && !baseNames.has(base)) ||
        (active && (base === null || activeBases.has(base)))) {
        throw new Error('Invalid alternative')
      }
      names.add(key)
      if (active) activeBases.add(base)
      return { name: name.trim(), sets, reps: parseReps(reps), restMax, base, active }
    })
    return [day, custom]
  }))
}

export function hasExerciseName(day, custom, name) {
  const key = exerciseNameKey(name)
  return [...PROGRAM[day], ...custom].some(exercise => exerciseNameKey(exercise.name) === key)
}

export function chooseVariant(custom, base, name) {
  return custom.map(exercise => exercise.base === base ?
    { ...exercise, active: exercise.name === name } : exercise)
}

function displayExercise({ name, sets, reps, restMax, base }) {
  return {
    name,
    target: `${sets} × ${reps}`,
    rest: restMax % 60 === 0 ? `${restMax / 60} мин` : `${restMax} сек`,
    restMax,
    base
  }
}

export function exercisesForDay(day, custom = [], preferences = {}) {
  const currentAlternatives = new Map(custom.filter(exercise => exercise.active)
    .map(exercise => [exercise.base, exercise]))
  const base = PROGRAM[day].map(exercise => {
    const alternative = currentAlternatives.get(exercise.name)
    return alternative ? displayExercise(alternative) : { ...exercise, base: exercise.name }
  })
  const items = [...base, ...custom.filter(exercise => exercise.base === null).map(displayExercise)]
  const order = preferences.order?.[day] ?? []
  const overrides = preferences.overrides?.[day] ?? {}
  const slot = exercise => exercise.base ?? exercise.name
  const positions = new Map(order.map((name, index) => [name, index]))
  return items
    .map(exercise => {
      const override = Object.hasOwn(overrides, exercise.name) ? overrides[exercise.name] : null
      return override ? { ...exercise, ...displayExercise({ ...override, name: exercise.name, base: exercise.base }) } : exercise
    })
    .sort((a, b) => (positions.get(slot(a)) ?? Infinity) - (positions.get(slot(b)) ?? Infinity))
}
