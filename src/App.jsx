import { useEffect, useRef, useState } from 'react'
import { DAY_DESCRIPTIONS, PROGRAM, targetSets } from './program.js'
import { chooseVariant, exercisesForDay, hasExerciseName } from './customProgram.js'
import { downloadBackup, parseBackup, readDiary, saveDiary, saveSelection } from './diary.js'
import ProgramEditor from './ProgramEditor.jsx'
import './App.css'

const dayNames = Object.keys(PROGRAM)
const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
const dayFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })

function SetResult({ set }) {
  return <strong>{numberFormat.format(Number(set.weight))} кг <span>×</span> {set.reps}</strong>
}

function RestTimer({ exercise, endTime, setEndTime }) {
  const [now, setNow] = useState(Date.now)
  const left = endTime ? Math.min(exercise.restMax, Math.max(0, Math.ceil((endTime - now) / 1000))) : exercise.restMax
  const running = Boolean(endTime && left > 0)
  const elapsed = endTime && left === 0

  useEffect(() => {
    if (!endTime) return undefined

    function tick() {
      const currentTime = Date.now()
      setNow(currentTime)
      if (currentTime < endTime) return
      window.clearInterval(interval)
      navigator.vibrate?.([200, 100, 200])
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
    <section className="card timer-card" aria-label="Таймер отдыха">
      <h3>Таймер отдыха</h3>
      <div className={`timer-ring ${elapsed ? 'elapsed' : ''}`} style={{ '--rest': `${left / exercise.restMax * 100}%` }}>
        <div className="timer-face">
          <span className="timer-clock" role="timer">{clock}</span>
          <span className="timer-caption" role="status">{elapsed ? 'Время вышло' : 'Мин / сек'}</span>
        </div>
      </div>
      <button type="button" className="button secondary timer-button" onClick={toggle}>
        <i className={running ? 'stop-icon' : 'play-icon'} aria-hidden="true" />
        {running ? 'Остановить' : 'Начать отдых'}
      </button>
    </section>
  )
}

function SetLog({ current, previous, onDelete }) {
  const [showHistory, setShowHistory] = useState(false)
  const [visible, setVisible] = useState(8)
  const sets = showHistory ? previous : current

  function selectHistory(value) {
    setShowHistory(value)
    setVisible(8)
  }

  return (
    <section className="card log-card">
      <div className="log-head">
        <h3>Журнал подходов</h3>
        <div className="log-tabs" role="group" aria-label="Период журнала">
          <button type="button" aria-pressed={!showHistory} onClick={() => selectHistory(false)}>Сейчас</button>
          <button type="button" aria-pressed={showHistory} onClick={() => selectHistory(true)}>История</button>
        </div>
      </div>
      {sets.length ? (
        <ul className="set-list">
          {sets.slice(0, visible).map((set, index) => (
            <li key={`${set.id}-${sets.length - index}`}>
              <span>{showHistory ? set.date : `Подход ${sets.length - index}`}</span>
              <SetResult set={set} />
              {!showHistory && (
                <button type="button" className="delete-button" onClick={() => onDelete(set.id)} aria-label={`Удалить подход ${sets.length - index}`}>×</button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="log-empty">{showHistory ? 'Прошлых подходов пока нет.' : 'Записанные подходы появятся здесь.'}</p>
      )}
      {sets.length > visible && (
        <button type="button" className="button subtle show-more" onClick={() => setVisible(visible + 8)}>Показать ещё</button>
      )}
    </section>
  )
}

function ExerciseDesk({ exercise, day, workouts, session, isLast, onAdd, onDelete, onPrevious, onNext, onVariants, onRemove }) {
  const sets = workouts.filter(set => set.day === day && set.exercise === exercise.name)
  const current = sets.filter(set => set.session === session)
  const previous = sets.filter(set => set.session !== session)
  const last = current[0] ?? previous[0]
  const [weight, setWeight] = useState(last?.weight ?? '')
  const [reps, setReps] = useState(last?.reps ?? '')
  const [endTime, setEndTime] = useState(null)
  const count = targetSets(exercise)
  const canAdvance = current.length >= count

  function adjustWeight(amount) {
    const value = Number(weight) || 0
    setWeight(Math.max(0, Number((value + amount).toFixed(2))))
  }

  function addSet(event) {
    event.preventDefault()
    const kilos = Number(weight)
    const repetitions = Number(reps)
    if (weight === '' || !Number.isFinite(kilos) || kilos < 0 || !Number.isInteger(repetitions) || repetitions < 1) return
    onAdd({
      id: crypto.randomUUID(),
      day,
      exercise: exercise.name,
      weight: String(kilos),
      reps: String(repetitions),
      date: new Date().toLocaleDateString('ru-RU'),
      session
    })
    setEndTime(Date.now() + exercise.restMax * 1000)
  }

  return (
    <div className="desk">
      <section className="card exercise-title">
        <div className="exercise-title-row">
          <div>
            <h2>{exercise.name}</h2>
            {exercise.base && exercise.base !== exercise.name && <p className="exercise-alternative">Вариант для «{exercise.base}»</p>}
          </div>
          {exercise.base ? (
            <button type="button" className="button secondary exercise-action" aria-haspopup="dialog" onClick={onVariants}>Варианты</button>
          ) : (
            <button type="button" className="button secondary exercise-action" onClick={onRemove}>Убрать из дня</button>
          )}
        </div>
        <div className="exercise-target">
          <span><b>{exercise.target}</b> · подходы × повторения</span>
          <span>Отдых <b>{exercise.rest}</b></span>
        </div>
      </section>

      <div className="desk-columns">
        <div className="desk-main">
          <section className="card entry-card">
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
              <div className="weight-buttons" role="group" aria-label="Коррекция веса">
                <button className="button subtle" type="button" onClick={() => adjustWeight(-2.5)}>−2,5 кг</button>
                <button className="button subtle" type="button" onClick={() => adjustWeight(2.5)}>+2,5 кг</button>
              </div>
              <button className="button primary add-button" type="submit"><span aria-hidden="true">+</span> Добавить подход</button>
            </form>
            <button type="button" className="button secondary next-button" disabled={!canAdvance} onClick={onNext}>
              {isLast ? 'Завершить тренировку' : 'Следующее упражнение'}
            </button>
            {onPrevious && (
              <button type="button" className="button previous-button" onClick={onPrevious}>Предыдущее упражнение</button>
            )}
          </section>
          <SetLog current={current} previous={previous} onDelete={onDelete} />
        </div>

        <aside className="desk-aside">
          <RestTimer exercise={exercise} endTime={endTime} setEndTime={setEndTime} />
          <section className="card previous-card">
            <h3>Прошлый результат</h3>
            {previous.length ? (
              <div className="previous-value"><SetResult set={previous[0]} /><span>{previous[0].date}</span></div>
            ) : <p>Здесь будет результат прошлой тренировки.</p>}
          </section>
        </aside>
      </div>
    </div>
  )
}

export default function App() {
  const [initial] = useState(readDiary)
  const [workouts, setWorkouts] = useState(initial.workouts)
  const [session, setSession] = useState(initial.session)
  const [program, setProgram] = useState(initial.program)
  const [day, setDay] = useState(dayNames.includes(initial.selection?.day) ? initial.selection.day : 'Push')
  const [exerciseIndex, setExerciseIndex] = useState(() => {
    const index = initial.selection?.index
    return Number.isInteger(index) && index >= 0 && index < exercisesForDay(day, program[day]).length ? index : 0
  })
  const [listOpen, setListOpen] = useState(false)
  const [editor, setEditor] = useState(null)
  const [notice, setNotice] = useState(initial.issue ? { message: initial.issue, error: true } : null)
  const fileInput = useRef(null)
  const custom = program[day] ?? []
  const exercises = exercisesForDay(day, custom)
  const exercise = exercises[exerciseIndex]
  const base = editor === 'variants' ? PROGRAM[day].find(item => item.name === exercise.base) : null
  const activeWorkout = workouts.filter(set => set.session === session && set.day === day)
  const completed = exercises.map(exercise =>
    activeWorkout.filter(set => set.exercise === exercise.name).length >= targetSets(exercise)
  )

  function commit(nextWorkouts, nextSession = session) {
    try {
      saveDiary(nextWorkouts, nextSession, program)
      setNotice(null)
    } catch {
      setNotice({ message: 'Браузер не сохранил изменения. Скачайте JSON, чтобы сохранить копию.', error: true })
    }
    setWorkouts(nextWorkouts)
    setSession(nextSession)
  }

  function select(nextDay, index) {
    setDay(nextDay)
    setExerciseIndex(index)
    setListOpen(false)
    saveSelection({ day: nextDay, index })
  }

  function updateDay(nextCustom, index = exerciseIndex) {
    const nextProgram = { ...program, [day]: nextCustom }
    try {
      saveDiary(workouts, session, nextProgram)
    } catch {
      return 'Браузер не сохранил программу. Проверьте доступ к локальному хранилищу.'
    }

    setProgram(nextProgram)
    setNotice(null)
    if (index !== exerciseIndex) select(day, index)
    setEditor(null)
    return ''
  }

  function addExercise(item) {
    if (hasExerciseName(day, custom, item.name)) return 'Упражнение с таким названием уже есть в этом дне.'
    const items = [...custom, item]
    return item.base ? updateDay(chooseVariant(items, item.base, item.name)) : updateDay(items, exercises.length)
  }

  function removeExercise() {
    if (!window.confirm(`Убрать «${exercise.name}» из дня ${day}? Записанные подходы сохранятся.`)) return
    const error = updateDay(custom.filter(item => item.name !== exercise.name), Math.min(exerciseIndex, exercises.length - 2))
    if (error) setNotice({ message: error, error: true })
  }

  function advance() {
    if (exerciseIndex + 1 < exercises.length) {
      select(day, exerciseIndex + 1)
      return
    }
    if (window.confirm('Завершить тренировку и начать новый цикл с Push? Записанные подходы останутся в истории.')) {
      commit(workouts, Date.now())
      select('Push', 0)
    }
  }

  async function importData(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    let imported
    try {
      imported = parseBackup(await file.text())
    } catch {
      setNotice({ message: 'Не удалось прочитать файл. Выберите JSON-копию из PPL Дневника.', error: true })
      return
    }

    const replacingProgram = imported.program && Object.values(program).some(items => items.length > 0)
    if (workouts.length > 0 || replacingProgram) {
      const question = imported.program ?
        'Заменить текущие записи и настройки упражнений данными из этой копии?' :
        'Заменить текущие записи данными из этой копии?'
      if (!window.confirm(question)) return
    }

    try {
      const nextProgram = imported.program ?? program
      saveDiary(imported.workouts, session, nextProgram)
      setWorkouts(imported.workouts)
      setProgram(nextProgram)
      const nextExercises = exercisesForDay(day, nextProgram[day])
      if (exerciseIndex >= nextExercises.length) select(day, nextExercises.length - 1)
      setNotice({
        message: imported.program ?
          'Записи и настройки упражнений загружены.' :
          `Копия загружена. В файле ${imported.workouts.length} подходов.`
      })
    } catch {
      setNotice({ message: 'Браузер не сохранил копию. Проверьте доступ к локальному хранилищу.', error: true })
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <div className="brand">
            <span className="brand-mark"><img src="/pwa-192x192.png" alt="" width="24" height="24" /></span>
            <span><b>PPL</b> Дневник</span>
          </div>
          <span className="local-label"><i aria-hidden="true" /> Локальное хранение</span>
        </div>
      </header>

      <main className="shell">
        <div className="page-intro">
          <h1>Дневник тренировок</h1>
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

        <div className="workout-layout">
          <aside className="workout-sidebar">
            <nav className={`card program-card ${listOpen ? 'is-open' : ''}`} aria-label="Упражнения">
              <div className="program-head">
                <h2>Упражнения</h2>
                <span title="Выполнено упражнений">{completed.filter(Boolean).length} / {exercises.length}</span>
              </div>
              <button type="button" className="mobile-program-heading" aria-expanded={listOpen} aria-controls="exercise-list" onClick={() => setListOpen(open => !open)}>
                <span>Упражнения</span><span>{exerciseIndex + 1} / {exercises.length}<i aria-hidden="true" /></span>
              </button>
              <ol className="exercise-list" id="exercise-list">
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
            </nav>
            <section className="card backup-card">
              <h2>Резервная копия</h2>
              <p>Перенесите записи и настройки упражнений через JSON-файл.</p>
              <div className="backup-actions">
                <button type="button" className="button secondary" onClick={() => downloadBackup(workouts, program)}>Скачать</button>
                <button type="button" className="button secondary" onClick={() => fileInput.current?.click()}>Загрузить</button>
                <input type="file" accept=".json,application/json" hidden ref={fileInput} onChange={importData} />
              </div>
              {notice && <p className={`notice ${notice.error ? 'error' : ''}`} role="status">{notice.message}</p>}
            </section>
          </aside>

          <ExerciseDesk
            key={`${session}-${day}-${exercise.name}`}
            exercise={exercise}
            day={day}
            session={session}
            workouts={workouts}
            isLast={exerciseIndex === exercises.length - 1}
            onAdd={set => commit([set, ...workouts])}
            onDelete={id => commit(workouts.filter(set => set.id !== id))}
            onPrevious={exerciseIndex > 0 ? () => select(day, exerciseIndex - 1) : undefined}
            onNext={advance}
            onVariants={() => setEditor('variants')}
            onRemove={removeExercise}
          />
        </div>
      </main>
      {editor && (
        <ProgramEditor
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
