import { useEffect, useState } from 'react'
import App from './App.jsx'
import { DiaryDataError, downloadJson, parseBackup } from './diary.js'
import { initializeDiary } from './diaryStore.js'

export default function DiaryLoader() {
  const [diary, setDiary] = useState(null)
  const [failure, setFailure] = useState(null)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let active = true
    initializeDiary().then(
      value => { if (active) setDiary(value) },
      error => { if (active) setFailure(error) }
    )
    return () => { active = false }
  }, [])

  async function recover(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    let backup
    try {
      backup = parseBackup(await file.text(), { recovery: true })
    } catch (error) {
      setNotice(error instanceof DiaryDataError ? error.message : 'Выберите исправную JSON-копию дневника.')
      return
    }
    if (!window.confirm('Восстановить дневник из выбранной копии?')) return
    try {
      setDiary(await initializeDiary(backup, failure.raw))
    } catch {
      setNotice('Не удалось восстановить дневник. Обновите страницу и проверьте доступ к хранилищу.')
    }
  }

  if (diary) return <App initial={diary} />
  if (!failure) return <main className="shell"><p role="status">Загрузка дневника…</p></main>
  return (
    <main className="shell">
      <h1>Восстановление дневника</h1>
      <p role="alert">{failure instanceof DiaryDataError ? failure.message : 'Не удалось открыть хранилище браузера. Проверьте доступ и повторите попытку.'}</p>
      {failure instanceof DiaryDataError && <>
        <button className="button secondary" onClick={() => downloadJson(failure.raw, 'ppl-recovery.json')}>Скачать исходные данные</button>
        <label>Загрузить резервную копию <input type="file" accept=".json,application/json" onChange={recover} /></label>
      </>}
      <button className="button secondary" onClick={() => window.location.reload()}>Повторить попытку</button>
      {notice && <p role="alert">{notice}</p>}
    </main>
  )
}
