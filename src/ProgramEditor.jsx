import { useEffect, useRef, useState } from 'react'
import { parseReps } from './customProgram.js'
import { targetSets } from './program.js'

export default function ProgramEditor({ day, base, current, variants, onAdd, onPick, onClose }) {
  const dialogRef = useRef(null)
  const [adding, setAdding] = useState(!base)
  const [error, setError] = useState('')
  const title = base ? (adding ? 'Добавить альтернативу' : 'Варианты упражнения') : 'Добавить упражнение'

  useEffect(() => {
    const dialog = dialogRef.current
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')

    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close()
    }
  }, [])

  async function add(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const name = fields.get('name').trim()
    const reps = parseReps(fields.get('reps'))
    if (!name || !reps) {
      setError('Введите название и число повторений или диапазон, например 8–12.')
      return
    }

    setError(await onAdd({
      name,
      sets: Number(fields.get('sets')),
      reps,
      restMax: Number(fields.get('rest')),
      base: base?.name ?? null,
      active: Boolean(base)
    }))
  }

  return (
    <dialog
      className="card program-editor"
      ref={dialogRef}
      aria-labelledby="program-editor-title"
      onCancel={event => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="program-editor-head">
        <h2 id="program-editor-title">{title}</h2>
        <button type="button" className="delete-button" onClick={onClose} aria-label="Закрыть">×</button>
      </div>
      <p className="program-editor-context">{day}{base ? ` · ${base.name}` : ''}</p>
      {adding ? (
        <form className="exercise-form" onSubmit={add}>
          <div className="field-grid">
            <label className="exercise-name-field">
              Название упражнения
              <input name="name" type="text" maxLength="100" required autoFocus />
            </label>
            <label>
              Подходы
              <input name="sets" type="number" inputMode="numeric" min="1" max="30" step="1" required defaultValue={base ? targetSets(base) : 3} />
            </label>
            <label>
              Повторения
              <input name="reps" type="text" maxLength="12" required defaultValue={base ? base.target.split(' × ')[1] : '8–12'} />
            </label>
            <label>
              Отдых, сек
              <input name="rest" type="number" inputMode="numeric" min="1" max="3600" step="1" required defaultValue={base?.restMax ?? 90} />
            </label>
          </div>
          {error && <p className="editor-error" role="alert">{error}</p>}
          <div className="program-editor-actions">
            <button type="button" className="button secondary" onClick={base ? () => { setError(''); setAdding(false) } : onClose}>
              {base ? 'К вариантам' : 'Отмена'}
            </button>
            <button type="submit" className="button primary">{base ? 'Добавить и выбрать' : 'Добавить'}</button>
          </div>
        </form>
      ) : (
        <>
          <ul className="variant-list" aria-label="Сохранённые варианты">
            {[base, ...variants].map(exercise => (
              <li key={exercise.name}>
                <button
                  type="button"
                  className="button secondary variant-option"
                  aria-pressed={exercise.name === current}
                  onClick={async () => setError(await onPick(exercise.name === base.name ? null : exercise.name))}
                >
                  <span>{exercise.name}</span>
                  <span>{exercise.name === base.name ? 'Базовое' : 'Альтернатива'}</span>
                </button>
              </li>
            ))}
          </ul>
          {error && <p className="editor-error" role="alert">{error}</p>}
          <div className="program-editor-actions">
            <button type="button" className="button primary" onClick={() => { setError(''); setAdding(true) }}>Добавить альтернативу</button>
          </div>
        </>
      )}
    </dialog>
  )
}
