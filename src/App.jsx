import { useEffect, useRef, useState } from 'react'
import { DAY_DESCRIPTIONS, PROGRAM, targetSets } from './program.js'
import { chooseVariant, exercisesForDay, hasExerciseName, parseReps } from './customProgram.js'
import { downloadBackup, parseBackup, DiaryDataError, readSelection, saveSelection, readTimer, saveTimer, WEIGHT_STEPS } from './diary.js'
import { DiaryConflict, readDiary, writeDiary } from './diaryStore.js'
import ProgramEditor from './ProgramEditor.jsx'
import './App.css'

const dayNames = Object.keys(PROGRAM)
const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
const dayFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })

function UiIcon({ name }) {
  const paths = {
    settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" /></>,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
    timer: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M9 2h6m-3 0v3" /></>,
    edit: <><path d="m15 5 4 4M4 20l5-1L20 8l-4-4L5 15z" /></>,
    left: <path d="m15 6-6 6 6 6" />,
    right: <path d="m9 6 6 6-6 6" />
  }
  return <svg className="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function SetResult({ set }) {
  return <strong>{numberFormat.format(Number(set.weight))} кг <span>×</span> {set.reps}</strong>
}

function RestTimer({ exercise, endTime, setEndTime }) {
  const [now, setNow] = useState(Date.now)
  const left = endTime ? Math.max(0, Math.ceil((endTime - now) / 1000)) : exercise.restMax
  const running = Boolean(endTime && left > 0)
  const elapsed = endTime && left === 0

  useEffect(() => {
    if (!endTime) return undefined

    function tick() {
      const currentTime = Date.now()
      setNow(currentTime)
      if (currentTime < endTime) return
      window.clearInterval(interval)
      if (currentTime - endTime < 2000) {
        try {
          if (localStorage.getItem('ppl-rest-alert') === String(endTime)) return
          localStorage.setItem('ppl-rest-alert', String(endTime))
        } catch { /* Vibration is best effort. */ }
        navigator.vibrate?.([200, 100, 200])
      }
    }

    const interval = window.setInterval(tick, 200)
    tick()
    return () => window.clearInterval(interval)
  }, [endTime])

  function toggle() {
    const currentTime = Date.now()
    setNow(currentTime)
    setEndTime(running ? null : currentTime + exercise.restMax * 1000)
  }

  const clock = [Math.floor(left / 60), left % 60].map(value => String(value).padStart(2, '0')).join(':')

  return (
    <section className={`inline-timer ${elapsed ? 'elapsed' : ''}`} aria-label="Таймер отдыха">
      <div className="timer-top">
        <div className="timer-label"><UiIcon name="timer" /><div><h3>Отдых</h3><span className="timer-caption" role="status">{elapsed ? 'Время вышло' : running ? 'Идёт отсчёт' : 'Готов к запуску'}</span></div></div>
        <span className="timer-clock" role="timer">{clock}</span>
      </div>
      <div className="timer-track" aria-hidden="true"><span style={{ width: `${Math.min(100, left / exercise.restMax * 100)}%` }} /></div>
      <div className="timer-controls">
        <button type="button" className="button subtle" disabled={!running} onClick={() => setEndTime(Math.max(Date.now(), endTime - 15000))}>−15 сек</button>
        <button type="button" className="button secondary timer-button" onClick={toggle}>{running ? 'Стоп' : 'Начать'}</button>
        <button type="button" className="button subtle" disabled={!running} onClick={() => setEndTime(endTime + 15000)}>+15 сек</button>
      </div>
    </section>
  )
}

function groupHistory(sets) {
  const groups = new Map()
  for (const set of sets) {
    const key = set.session == null ? set.date : String(set.session)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(set)
  }
  return [...groups.values()]
}

function SetLog({ current, previous, onDelete, onEdit }) {
  const [showHistory, setShowHistory] = useState(false)
  const [visible, setVisible] = useState(8)
  const [editing, setEditing] = useState(null)
  const groups = showHistory ? groupHistory(previous) : [current]
  async function edit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const weight = Number(fields.get('weight'))
    const reps = Number(fields.get('reps'))
    if (!Number.isFinite(weight) || weight < 0 || !Number.isInteger(reps) || reps < 1) return
    if (await onEdit(editing, { weight: String(weight), reps: String(reps) })) setEditing(null)
  }
  return (
    <section className="card log-card">
      <div className="log-head">
        <h3>Журнал подходов</h3>
        <div className="log-tabs" role="group" aria-label="Период журнала">
          {[false, true].map(value => <button key={String(value)} type="button" aria-pressed={showHistory === value} onClick={() => { setShowHistory(value); setVisible(8); setEditing(null) }}>{value ? 'История' : 'Сейчас'}</button>)}
        </div>
      </div>
      {groups.some(group => group.length) ? groups.slice(0, showHistory ? visible : 1).map(group => (
        <div key={group[0].id}>
          {showHistory && <h4 className="history-date">{group[0].date}</h4>}
          <ul className="set-list">
            {group.slice(0, showHistory ? group.length : visible).map((set, index) => (
              <li key={set.id}>
                {editing?.id === set.id ? (
                  <form className="edit-set" onSubmit={edit}>
                    <div className="field-grid">
                      <label>Вес, кг<input name="weight" type="number" min="0" step="0.01" inputMode="decimal" required defaultValue={set.weight} /></label>
                      <label>Повторения<input name="reps" type="number" min="1" step="1" inputMode="numeric" required defaultValue={set.reps} /></label>
                    </div>
                    <div className="timer-adjust">
                      <button type="button" className="button secondary" onClick={() => setEditing(null)}>Отмена</button>
                      <button type="submit" className="button primary">Сохранить</button>
                    </div>
                  </form>
                ) : (
                  <>
                    <span>Подход {group.length - index}</span>
                    <button type="button" className="button result-edit" onClick={() => setEditing(set)} aria-label="Редактировать подход"><SetResult set={set} /><UiIcon name="edit" /></button>
                    {!showHistory && <button type="button" className="delete-button" onClick={() => { if (window.confirm('Удалить подход?')) onDelete(set.id) }} aria-label="Удалить подход">×</button>}
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )) : <p className="log-empty">{showHistory ? 'Прошлых подходов пока нет.' : 'Записанные подходы появятся здесь.'}</p>}
      {(showHistory ? groups.length : current.length) > visible && <button type="button" className="button subtle show-more" onClick={() => setVisible(visible + 8)}>Показать ещё</button>}
    </section>
  )
}

function ExerciseDesk({ exercise, day, workouts, session, isLast, index, total, onAdd, onDelete, onEdit, onPrevious, onNext, onVariants, onRemove, onSettings, step, endTime, setEndTime }) {
  const sets = workouts.filter(set => set.day === day && set.exercise === exercise.name)
  const current = sets.filter(set => set.session === session)
  const previous = sets.filter(set => set.session !== session)
  const last = current[0] ?? previous[0]
  const previousSession = groupHistory(previous)[0] ?? []
  const [weight, setWeight] = useState(last?.weight ?? '')
  const [reps, setReps] = useState(last?.reps ?? '')
  const count = targetSets(exercise)
  const canAdvance = current.length >= count

  function adjustWeight(amount) {
    const value = Number(weight) || 0
    setWeight(Math.max(0, Number((value + amount).toFixed(2))))
  }

  async function addSet(event) {
    event.preventDefault()
    const kilos = Number(weight)
    const repetitions = Number(reps)
    if (weight === '' || !Number.isFinite(kilos) || kilos < 0 || !Number.isInteger(repetitions) || repetitions < 1) return
    const saved = await onAdd({
      id: crypto.randomUUID(),
      day,
      exercise: exercise.name,
      weight: String(kilos),
      reps: String(repetitions),
      date: new Date().toLocaleDateString('ru-RU'),
      timestamp: Date.now(),
      session
    })
    if (saved) setEndTime(Date.now() + exercise.restMax * 1000)
  }

  return (
    <div className="desk desk-compact">
      <section className="card work-card">
        <div className="exercise-title">
        <div className="exercise-title-row">
          <div className="exercise-name">
            <p className="eyebrow">Упражнение {index + 1} из {total}</p>
            <h2>{exercise.name}</h2>
            {exercise.base && exercise.base !== exercise.name && <p className="exercise-alternative">Вариант для «{exercise.base}»</p>}
          </div>
          <details className="action-menu">
            <summary aria-label="Действия с упражнением"><UiIcon name="more" /></summary>
            <div className="menu-panel">
              <button type="button" onClick={event => { event.currentTarget.closest('details').open = false; onSettings() }}>Настроить</button>
              {exercise.base ? (
                <button type="button" onClick={event => { event.currentTarget.closest('details').open = false; onVariants() }}>Варианты</button>
              ) : (
                <button type="button" onClick={event => { event.currentTarget.closest('details').open = false; onRemove() }}>Убрать из дня</button>
              )}
            </div>
          </details>
        </div>
        <div className="exercise-target">
          <span><b>{exercise.target}</b> · подходы × повторения</span>
          <span><UiIcon name="timer" /> <b>{exercise.rest}</b></span>
        </div>
        </div>
          <section className="entry-card">
            <div className="entry-heading">
              <h3>Записать подход</h3>
              <span className={canAdvance ? 'complete' : ''} aria-live="polite">{current.length} / {count}</span>
            </div>
            <div className="set-progress" aria-hidden="true">
              {Array.from({ length: count }, (_, index) =>
                <span key={index} className={index < current.length ? 'filled' : ''} />)}
            </div>
            <form onSubmit={addSet}>
              <div className="field-grid">
                <label htmlFor="weight">
                  Вес, кг
                  <input id="weight" type="number" inputMode="decimal" min="0" step="0.01" required placeholder="0" value={weight} onChange={(event) => setWeight(event.target.value)} />
                </label>
                <label htmlFor="reps">
                  Повторения
                  <input id="reps" type="number" inputMode="numeric" min="1" step="1" required placeholder="0" value={reps} onChange={(event) => setReps(event.target.value)} />
                </label>
              </div>
              <div className="quick-controls">
                <div className="weight-buttons" role="group" aria-label="Коррекция веса">
                  <button className="button subtle" type="button" onClick={() => adjustWeight(-step)}>−{numberFormat.format(step)}</button>
                  <button className="button subtle" type="button" onClick={() => adjustWeight(step)}>+{numberFormat.format(step)}</button>
                </div>
                <div className="weight-buttons" role="group" aria-label="Коррекция повторений">
                  <button className="button subtle" type="button" aria-label="Уменьшить повторения" onClick={() => setReps(Math.max(1, (Number(reps) || 1) - 1))}>−1</button>
                  <button className="button subtle" type="button" aria-label="Увеличить повторения" onClick={() => setReps((Number(reps) || 0) + 1)}>+1</button>
                </div>
              </div>
              <button className="button primary add-button" type="submit"><span aria-hidden="true">+</span> Записать подход</button>
            </form>
            <RestTimer exercise={exercise} endTime={endTime} setEndTime={setEndTime} />
            <div className="exercise-navigation">
              {onPrevious && <button type="button" className="button secondary previous-button" onClick={onPrevious} aria-label="Предыдущее упражнение"><UiIcon name="left" /></button>}
              <button type="button" className="button secondary next-button" disabled={!canAdvance} onClick={() => onNext(Date.now())}>{isLast ? 'Завершить тренировку' : 'Следующее упражнение'}<UiIcon name="right" /></button>
            </div>
          </section>
        </section>
        <aside className="workout-results">
          <section className="card previous-card">
            <h3>Прошлая тренировка</h3>
            {previousSession.length ? (
              <><p>{previousSession[0].date}</p><ol className="previous-sets">{[...previousSession].reverse().map((set, index) => <li key={set.id}><span>{index + 1}.</span><SetResult set={set} /></li>)}</ol></>
            ) : <p>Здесь будет результат прошлой тренировки.</p>}
          </section>
          <SetLog current={current} previous={previous} onDelete={onDelete} onEdit={onEdit} />
        </aside>
    </div>
  )
}

function ExerciseSettings({ exercise, index, count, onMove, onSubmit, onClose, error }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])
  return (
    <dialog ref={ref} className="card program-editor" onCancel={event => { event.preventDefault(); onClose() }} aria-label="Настройки упражнения">
      <div className="program-editor-head"><h2>Настройки упражнения</h2><button className="delete-button" type="button" onClick={onClose} aria-label="Закрыть">×</button></div>
      <p className="program-editor-context">{exercise.name}</p>
      <form className="exercise-form" onSubmit={onSubmit}>
        <div className="field-grid">
          <label>Подходы<input name="sets" type="number" min="1" max="30" required defaultValue={targetSets(exercise)} /></label>
          <label>Повторения<input name="reps" required maxLength="12" defaultValue={exercise.target.split(' × ')[1]} /></label>
          <label>Отдых, сек<input name="rest" type="number" min="1" max="3600" required defaultValue={exercise.restMax} /></label>
        </div>
        <div className="timer-adjust">
          <button type="button" className="button secondary" disabled={index === 0} onClick={() => onMove(-1)}>↑ Выше</button>
          <button type="button" className="button secondary" disabled={index === count - 1} onClick={() => onMove(1)}>↓ Ниже</button>
        </div>
        {error && <p role="alert" className="editor-error">{error}</p>}
        <div className="program-editor-actions"><button type="button" className="button secondary" onClick={onClose}>Закрыть</button><button type="submit" className="button primary">Сохранить</button></div>
      </form>
    </dialog>
  )
}

export default function App({ initial }) {
  const [diary, setDiary] = useState(initial)
  const { workouts, sessions, preferences, program } = diary
  const [endTime, setEndTime] = useState(readTimer)
  const [selection] = useState(readSelection)
  const [day, setDay] = useState(dayNames.includes(selection?.day) ? selection.day : 'Push')
  const [selectedIndex, setExerciseIndex] = useState(Number.isInteger(selection?.index) && selection.index >= 0 ? selection.index : 0)
  const [listOpen, setListOpen] = useState(false)
  const [editor, setEditor] = useState(null)
  const [settingsError, setSettingsError] = useState('')
  const [notice, setNotice] = useState(null)
  const fileInput = useRef(null)
  const custom = program[day] ?? []
  const session = sessions[day]
  const exercises = exercisesForDay(day, custom, preferences)
  const exerciseIndex = Math.min(selectedIndex, exercises.length - 1)
  const exercise = exercises[exerciseIndex]
  const base = editor === 'variants' ? PROGRAM[day].find(item => item.name === exercise.base) : null
  const activeWorkout = workouts.filter(set => set.session === session && set.day === day)
  const completed = exercises.map(exercise =>
    activeWorkout.filter(set => set.exercise === exercise.name).length >= targetSets(exercise)
  )

  const channel = useRef(null)
  const saving = useRef(false)
  useEffect(() => {
    let active = true
    async function refresh() {
      try {
        const latest = await readDiary()
        if (active) setDiary(current => latest.revision > current.revision ? latest : current)
      } catch {
        if (active) setNotice({ message: 'Не удалось обновить дневник из хранилища.', error: true })
      }
    }
    const updates = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ppl-diary-updates') : null
    channel.current = updates
    updates?.addEventListener('message', refresh)
    window.addEventListener('focus', refresh)
    void refresh()
    return () => {
      active = false
      updates?.close()
      channel.current = null
      window.removeEventListener('focus', refresh)
    }
  }, [])

  async function commit(action) {
    if (saving.current) return null
    saving.current = true
    try {
      const latest = await writeDiary(action, diary.revision)
      setDiary(current => latest.revision >= current.revision ? latest : current)
      setNotice(null)
      try { channel.current?.postMessage(latest.revision) } catch { /* Other tabs also refresh on focus. */ }
      return latest
    } catch (error) {
      let message = 'Браузер не сохранил изменения. Проверьте доступное место и повторите попытку.'
      if (error instanceof DiaryConflict) {
        message = error.message
        try {
          const latest = await readDiary()
          setDiary(current => latest.revision >= current.revision ? latest : current)
        } catch { /* Keep the last confirmed state. */ }
      }
      setNotice({ message, error: true })
      return null
    } finally {
      saving.current = false
    }
  }

  function select(nextDay, index) {
    setDay(nextDay)
    setExerciseIndex(index)
    setListOpen(false)
    saveSelection({ day: nextDay, index })
  }

  async function updateDay(nextCustom, index = exerciseIndex) {
    const nextProgram = { ...program, [day]: nextCustom }
    if (!await commit({ type: 'program', program: nextProgram })) return 'Не удалось сохранить программу.'
    if (index !== exerciseIndex) select(day, index)
    setEditor(null)
    return ''
  }

  function addExercise(item) {
    if (hasExerciseName(day, custom, item.name)) return 'Упражнение с таким названием уже есть в этом дне.'
    const items = [...custom, item]
    return item.base ? updateDay(chooseVariant(items, item.base, item.name)) : updateDay(items, exercisesForDay(day, items, preferences).findIndex(exercise => exercise.name === item.name))
  }

  async function removeExercise() {
    if (!window.confirm(`Убрать «${exercise.name}» из дня ${day}? Записанные подходы сохранятся.`)) return
    const error = await updateDay(custom.filter(item => item.name !== exercise.name), Math.min(exerciseIndex, exercises.length - 2))
    if (error) setNotice({ message: error, error: true })
  }

  function changeTimer(value) {
    setEndTime(value)
    saveTimer(value)
  }

  async function updatePreferences(next, index = exerciseIndex) {
    if (!await commit({ type: 'preferences', preferences: next })) return false
    if (index !== exerciseIndex) select(day, index)
    return true
  }

  async function configureExercise(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const reps = parseReps(String(fields.get('reps')))
    if (!reps) {
      setSettingsError('Укажи число или диапазон повторений, например 8–12.')
      return
    }
    const sets = Number(fields.get('sets'))
    const restMax = Number(fields.get('rest'))
    if (!Number.isInteger(sets) || sets < 1 || sets > 30 || !Number.isInteger(restMax) || restMax < 1 || restMax > 3600) return
    const next = { ...preferences, overrides: { ...preferences.overrides, [day]: { ...preferences.overrides[day], [exercise.name]: { sets, reps, restMax } } } }
    if (await updatePreferences(next)) setEditor(null)
    else setSettingsError('Не удалось сохранить настройки.')
  }

  async function moveExercise(delta) {
    const order = exercises.map(item => item.base ?? item.name)
    const nextIndex = exerciseIndex + delta
    if (nextIndex < 0 || nextIndex >= order.length) return
    ;[order[exerciseIndex], order[nextIndex]] = [order[nextIndex], order[exerciseIndex]]
    if (!await updatePreferences({ ...preferences, order: { ...preferences.order, [day]: order } }, nextIndex)) setSettingsError('Не удалось сохранить порядок.')
  }

  async function advance(now) {
    if (exerciseIndex + 1 < exercises.length) {
      select(day, exerciseIndex + 1)
      return
    }
    const missing = completed.findIndex(value => !value)
    if (missing !== -1) {
      select(day, missing)
      setNotice({ message: 'Сначала закончи оставшиеся упражнения.', error: true })
      return
    }
    const nextDay = dayNames[(dayNames.indexOf(day) + 1) % dayNames.length]
    if (window.confirm(`Завершить тренировку ${day}? Следующая — ${nextDay}. Записи сохранятся в истории.`)) {
      if (!await commit({ type: 'finish', day, session: Math.max(now, session + 1) })) return
      changeTimer(null)
      select(nextDay, 0)
    }
  }

  async function importData(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    let imported
    try {
      imported = parseBackup(await file.text())
    } catch (error) {
      setNotice({ message: error instanceof DiaryDataError ? error.message : 'Не удалось прочитать файл. Выберите JSON-копию из PPL Дневника.', error: true })
      return
    }

    const replacingProgram = imported.program && (Object.values(program).some(items => items.length > 0) || Object.keys(preferences.overrides).length > 0 || Object.keys(preferences.order).length > 0)
    if (workouts.length > 0 || replacingProgram) {
      const question = imported.program ?
        'Заменить текущие записи и настройки упражнений данными из этой копии?' :
        'Заменить текущие записи данными из этой копии?'
      if (!window.confirm(question)) return
    }

    const latest = await commit({ type: 'import', backup: imported })
    if (!latest) return
    changeTimer(null)
    const nextExercises = exercisesForDay(day, latest.program[day], latest.preferences)
    if (exerciseIndex >= nextExercises.length) select(day, nextExercises.length - 1)
    setNotice({
      message: imported.program ?
        'Записи и настройки упражнений загружены.' :
        `Копия загружена. В файле ${imported.workouts.length} подходов.`
    })
  }

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <div className="brand">
            <span className="brand-mark"><img src="/pwa-192x192.png" alt="" width="24" height="24" /></span>
            <span><b>PPL</b> Дневник</span>
          </div>
          <details className="action-menu diary-menu">
            <summary aria-label="Настройки дневника"><UiIcon name="settings" /></summary>
            <div className="menu-panel settings-panel">
              <h2>Настройки дневника</h2>
              <label className="step-choice">Шаг веса <select value={preferences.step} onChange={event => updatePreferences({ ...preferences, step: Number(event.target.value) })}>{WEIGHT_STEPS.map(value => <option key={value} value={value}>{numberFormat.format(value)} кг</option>)}</select></label>
              <h3>Резервная копия</h3>
              <p>Записи хранятся на этом устройстве.</p>
              <div className="backup-actions">
                <button type="button" className="button secondary" onClick={() => downloadBackup(workouts, program, preferences, sessions)}>Скачать</button>
                <button type="button" className="button secondary" onClick={event => { event.currentTarget.closest('details').open = false; fileInput.current?.click() }}>Загрузить</button>
              </div>
            </div>
          </details>
          <input type="file" accept=".json,application/json" hidden ref={fileInput} onChange={importData} />
        </div>
      </header>

      <main className="shell">
        <div className="page-intro">
          <h1>Тренировка</h1>
          <time className="today">{dayFormat.format(new Date())}</time>
        </div>

        <nav className="day-picker" aria-label="Программа тренировки">
          {dayNames.map(name => (
            <button key={name} type="button" aria-pressed={day === name} onClick={() => day !== name && select(name, 0)}>
              <strong>{name}</strong>
              <span>{DAY_DESCRIPTIONS[name]}</span>
            </button>
          ))}
        </nav>

        <section className="workout-progress" aria-label="Прогресс тренировки">
          <div className="progress-caption"><span>Прогресс тренировки</span><strong>{completed.filter(Boolean).length} / {exercises.length}</strong></div>
          <div className="workout-progress-track" aria-hidden="true">{completed.map((done, index) => <span key={index} className={done ? 'done' : ''} />)}</div>
        </section>
        {notice && <p className={`notice page-notice ${notice.error ? 'error' : ''}`} role="status">{notice.message}</p>}
        <div className="workout-layout">
          <aside className="workout-sidebar">
            <nav className={`card program-card ${listOpen ? 'is-open' : ''}`} aria-label="Упражнения">
              <div className="program-head">
                <h2>Упражнения</h2>
                <span>{exercises.length}</span>
              </div>
              <button type="button" className="mobile-program-heading" aria-expanded={listOpen} aria-controls="program-content" onClick={() => setListOpen(open => !open)}>
                <span>Упражнения</span><span>{exerciseIndex + 1} / {exercises.length}<i aria-hidden="true" /></span>
              </button>
              <div className="program-content" id="program-content">
              <ol className="exercise-list">
                {exercises.map((exercise, index) => (
                  <li key={exercise.base ?? exercise.name}>
                    <button type="button" onClick={() => select(day, index)} aria-current={index === exerciseIndex ? 'true' : undefined}>
                      <span className={`exercise-number ${completed[index] ? 'done' : ''}`} aria-label={completed[index] ? 'Выполнено' : undefined}>{completed[index] ? '✓' : index + 1}</span>
                      <span>{exercise.name}</span>
                    </button>
                  </li>
                ))}
              </ol>
              <div className="program-actions">
                <button type="button" className="button secondary" aria-haspopup="dialog" onClick={() => setEditor('add')}>Добавить упражнение</button>
              </div>
              </div>
            </nav>

          </aside>

          <ExerciseDesk
            key={`${session}-${day}-${exercise.name}`}
            exercise={exercise}
            day={day}
            session={session}
            workouts={workouts}
            isLast={exerciseIndex === exercises.length - 1}
            index={exerciseIndex}
            total={exercises.length}
            onAdd={set => commit({ type: 'add', set })}
            onDelete={id => commit({ type: 'delete', id })}
            onEdit={(original, patch) => commit({ type: 'edit', id: original.id, original, patch })}
            onSettings={() => { setSettingsError(''); setEditor('settings') }}
            step={preferences.step}
            endTime={endTime}
            setEndTime={changeTimer}
            onPrevious={exerciseIndex > 0 ? () => select(day, exerciseIndex - 1) : undefined}
            onNext={advance}
            onVariants={() => setEditor('variants')}
            onRemove={removeExercise}
          />
        </div>
      </main>
      {editor === 'settings' && (
        <ExerciseSettings key={exercise.name} error={settingsError} exercise={exercise} index={exerciseIndex} count={exercises.length} onMove={moveExercise} onSubmit={configureExercise} onClose={() => setEditor(null)} />
      )}
      {(editor === 'add' || (editor === 'variants' && base)) && (
        <ProgramEditor
          key={base?.name ?? day}
          day={day}
          base={base}
          current={exercise.name}
          variants={base ? custom.filter(item => item.base === base.name) : []}
          onAdd={addExercise}
          onPick={name => updateDay(chooseVariant(custom, base.name, name))}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  )
}
