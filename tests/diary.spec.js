import { expect, test } from '@playwright/test'
import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { PROGRAM, targetSets } from '../src/program.js'

const first = PROGRAM.Push[0].name
const session = 1700000000000
function workout(id, weight, exercise = first) {
  return { id, day: 'Push', exercise, weight, reps: '8', date: '14.11.2023', session }
}

async function start(page, legacy) {
  if (legacy !== undefined) {
    await page.addInitScript(raw => {
      if (localStorage.getItem('ppl-diary') === null) localStorage.setItem('ppl-diary', raw)
    }, JSON.stringify(legacy))
  }
  await page.goto('/')
}

async function fillSet(page, weight) {
  await page.getByLabel('Вес, кг', { exact: true }).fill(String(weight))
  await page.getByLabel('Повторения', { exact: true }).fill('8')
}
const submit = page => page.getByRole('button', { name: 'Записать подход' }).click()
const results = page => page.locator('.set-list li')
const upload = (page, data) => page.locator('input[type=file]').setInputFiles({
  name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data))
})

// Abort after a request has been issued, before the transaction can commit.
async function abortNextWrite(page) {
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args)
      if (this.name === 'state') {
        IDBObjectStore.prototype.put = put
        this.transaction.abort()
      }
      return request
    }
  })
}

test('two tabs can add concurrently, starting with an empty diary', async ({ page, context }) => {
  const other = await context.newPage()
  await Promise.all([start(page), start(other)])
  await Promise.all([fillSet(page, 35), fillSet(other, 40)])
  await Promise.all([submit(page), submit(other)])
  for (const tab of [page, other]) {
    await expect(results(tab)).toHaveCount(2)
    await tab.reload()
    await expect(results(tab)).toHaveCount(2)
    await expect(results(tab).filter({ hasText: '35 кг' })).toHaveCount(1)
    await expect(results(tab).filter({ hasText: '40 кг' })).toHaveCount(1)
  }
})

test('a damaged legacy diary stays downloadable until confirmed recovery', async ({ page }) => {
  const damaged = { workouts: [workout('good', 30), {}], session }
  await start(page, damaged)
  await expect(page.getByRole('heading', { name: 'Восстановление дневника' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Записать подход' })).toHaveCount(0)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Скачать исходные данные' }).click()
  expect(await readFile(await (await download).path(), 'utf8')).toBe(JSON.stringify(damaged))
  const backup = { version: 3, program: {}, sessions: { Push: session }, workouts: [workout('good', 30)] }
  page.once('dialog', dialog => dialog.dismiss())
  await upload(page, backup)
  await expect(page.getByRole('heading', { name: 'Восстановление дневника' })).toBeVisible()
  page.once('dialog', dialog => dialog.accept())
  await upload(page, backup)
  await expect(results(page)).toHaveCount(1)
  await page.reload()
  await expect(results(page)).toContainText('30 кг')
  expect(await page.evaluate(() => localStorage.getItem('ppl-diary'))).toBe(JSON.stringify(damaged))
})

test('a failed set preserves the form, rolls back the log and leaves the timer stopped', async ({ page }) => {
  await start(page)
  await fillSet(page, 35)
  await abortNextWrite(page)
  await submit(page)
  await expect(page.locator('.page-notice')).toContainText('не сохранил')
  await expect(results(page)).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Таймер отдыха' }).getByRole('button', { name: 'Начать' })).toBeVisible()
  await expect(page.getByRole('timer')).toHaveCount(0)
  await expect(page.locator('#weight')).toHaveValue('35')
  await expect(page.locator('#reps')).toHaveValue('8')
  await submit(page)
  await expect(page.getByRole('timer')).toBeVisible()
  await page.reload()
  await expect(results(page)).toHaveCount(1)
})

test('finishing a session advances the day only after a successful write', async ({ page }) => {
  const workouts = PROGRAM.Push.flatMap(exercise => Array.from(
    { length: targetSets(exercise) }, (_, index) => workout(exercise.name + index, 30, exercise.name)
  ))
  await start(page, { session, workouts })
  await page.locator('.exercise-list button').last().click()
  const finish = page.getByRole('button', { name: 'Завершить тренировку' })
  page.on('dialog', dialog => dialog.accept())
  await abortNextWrite(page)
  await finish.click()
  await expect(page.locator('.page-notice')).toContainText('не сохранил')
  await expect(finish).toBeEnabled()
  await page.reload()
  await expect(finish).toBeEnabled()
  await finish.click()
  await expect(page.locator('.day-picker [aria-pressed=true]')).toContainText('Pull')
  await page.reload()
  await expect(page.locator('.day-picker [aria-pressed=true]')).toContainText('Pull')
})

test('duplicate IDs in every supported backup format leave the current log intact', async ({ page }) => {
  await start(page, { session, workouts: [workout('original', 25)] })
  await expect(results(page)).toHaveCount(1)
  const duplicates = [workout(1, 50), workout('1', 60)]
  for (const backup of [duplicates, { version: 2, workouts: duplicates, program: {} }, { version: 3, workouts: duplicates, program: {} }]) {
    await upload(page, backup)
    await expect(page.locator('.page-notice')).toContainText('повторяются идентификаторы')
    await page.reload()
    await expect(results(page)).toHaveCount(1)
    await expect(results(page)).toContainText('25 кг')
  }
})

test('a stale edit cannot overwrite a change to the same set in another tab', async ({ page, context }) => {
  await start(page, { session, workouts: [workout('shared', 30)] })
  const other = await context.newPage()
  await start(other)
  for (const tab of [page, other]) {
    await tab.locator('.set-journal summary').click()
    await tab.getByRole('button', { name: 'Редактировать подход' }).click()
  }
  await page.locator('.edit-set [name=weight]').fill('35')
  await page.locator('.edit-set').getByRole('button', { name: 'Сохранить' }).click()
  await expect(results(page)).toContainText('35 кг')
  await other.locator('.edit-set [name=weight]').fill('40')
  await other.locator('.edit-set').getByRole('button', { name: 'Сохранить' }).click()
  await expect(other.locator('.page-notice')).toContainText('изменился в другой вкладке')
  await other.locator('.edit-set').getByRole('button', { name: 'Отмена' }).click()
  await expect(results(other)).toContainText('35 кг')
  await other.reload()
  await expect(results(other)).toContainText('35 кг')
})

test('old separate storage keys migrate once, retaining set order and selection', async ({ page }) => {
  await page.addInitScript(({ sets, session }) => {
    localStorage.setItem('my-ppl-workouts', JSON.stringify(sets))
    localStorage.setItem('ppl-session', String(session))
    localStorage.setItem('ppl-selection', JSON.stringify({ day: 'Push', index: 1 }))
  }, { sets: [workout(2, 35, PROGRAM.Push[1].name), workout(1, 30, PROGRAM.Push[1].name)], session })
  await start(page)
  await expect(page.locator('.exercise-name h2')).toHaveText(PROGRAM.Push[1].name)
  await expect(results(page).first()).toContainText('35 кг')
  await expect(results(page).last()).toContainText('30 кг')
  page.once('dialog', dialog => dialog.accept())
  await page.locator('.set-journal summary').click()
  await results(page).first().getByRole('button', { name: 'Удалить подход' }).click()
  await expect(results(page)).toHaveCount(1)
  await page.reload()
  await expect(results(page)).toHaveCount(1)
  await expect(results(page)).toContainText('30 кг')
})

test('a damaged stored set can be recovered from a corrected copy of the raw export', async ({ page }) => {
  await start(page, { session, workouts: [workout('good', 30)] })
  await expect(results(page)).toHaveCount(1)
  await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('ppl-workout-diary')
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('sets', 'readwrite')
      tx.objectStore('sets').add({ id: 'damaged' })
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onabort = () => reject(tx.error)
    }
    open.onerror = () => reject(open.error)
  }))
  await page.reload()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Скачать исходные данные' }).click()
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  expect(exported.workouts).toHaveLength(2)
  exported.workouts = exported.workouts.filter(set => set.id !== 'damaged')
  page.once('dialog', dialog => dialog.accept())
  await upload(page, exported)
  await expect(results(page)).toContainText('30 кг')
  await page.reload()
  await expect(results(page)).toHaveCount(1)
})

test('mobile entry shows only the controls needed for the current set', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await start(page)
  await page.clock.setFixedTime(new Date('2026-12-04T12:00:00Z'))
  const picker = page.getByRole('button', { name: 'Упражнение 1 из 5' })
  const next = page.getByRole('button', { name: 'Следующее упражнение' })
  const timer = page.getByRole('region', { name: 'Таймер отдыха' })
  await expect(picker).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('heading', { name: 'Подход 1 из 4' })).toBeVisible()
  await expect(page.locator('.set-journal')).toHaveCount(0)
  await expect(next).toHaveCount(0)
  await expect(timer.getByRole('button')).toHaveCount(1)
  await timer.getByRole('button', { name: 'Начать' }).click()
  await expect(timer.getByRole('timer')).toBeVisible()
  await timer.getByRole('button', { name: '+15 сек' }).click()
  await expect(timer.getByRole('timer')).toHaveText('03:15')
  await timer.getByRole('button', { name: '−15 сек' }).click()
  await timer.getByRole('button', { name: 'Стоп' }).click()
  await expect(timer.getByRole('button')).toHaveCount(1)
  await fillSet(page, 40)
  for (let count = 1; count <= 4; count++) {
    await submit(page)
    if (count < 4) {
      await expect(page.getByRole('heading', { name: `Подход ${count + 1} из 4` })).toBeVisible()
      await expect(next).toHaveCount(0)
    }
  }
  await expect(page.getByRole('heading', { name: 'Записано подходов: 4' })).toBeVisible()
  await expect(timer.getByRole('timer')).toBeVisible()
  await next.click()
  await expect(page.getByRole('button', { name: 'Упражнение 2 из 5' })).toBeVisible()
  await expect(next).toHaveCount(0)
  await page.getByRole('button', { name: 'Упражнение 2 из 5' }).click()
  await page.locator('.exercise-list button').last().click()
  await expect(page.getByRole('button', { name: 'Упражнение 5 из 5' })).toHaveAttribute('aria-expanded', 'false')
})

test('the last result opens the exercise log with both previous and current sets', async ({ page }) => {
  await start(page, { session, workouts: [workout('today', 42), { ...workout('prev', 40), session: session - 1 }] })
  const journal = page.locator('.set-journal')
  await expect(journal.locator('summary')).toContainText('В прошлый раз · 40 кг')
  await expect(journal.getByRole('list')).toBeHidden()
  await journal.locator('summary').focus()
  await page.keyboard.press('Enter')
  await expect(journal.getByRole('button', { name: 'История' })).toHaveAttribute('aria-pressed', 'true')
  await expect(results(page)).toContainText('40 кг')
  await journal.getByRole('button', { name: 'Сейчас' }).click()
  await expect(results(page)).toContainText('42 кг')
  await journal.locator('summary').click()
  await expect(journal.getByRole('list')).toBeHidden()
})
