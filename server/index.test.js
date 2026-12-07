import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createApp } from './index.js'

test('habit routines, check-ins, calendar, and settings persist through the API', async (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'daily-balance-'))
  const { app, db } = createApp({ dbPath: path.join(directory, 'test.sqlite') })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const baseUrl = `http://127.0.0.1:${address.port}`

  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    db.close()
    rmSync(directory, { recursive: true, force: true })
  })

  const initial = await fetch(`${baseUrl}/api/dashboard?date=2026-12-07`).then((response) => response.json())
  assert.equal(initial.habits.length, 4)
  assert.equal(initial.completed, 0)

  const createdResponse = await fetch(`${baseUrl}/api/habits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Evening journal', detail: '5 minutes' }),
  })
  assert.equal(createdResponse.status, 201)
  const created = await createdResponse.json()

  for (const date of ['2026-12-06', '2026-12-07']) {
    const response = await fetch(`${baseUrl}/api/habits/${created.id}/check-in`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, completed: true }),
    })
    assert.equal(response.status, 200)
  }

  const checkedDashboard = await fetch(`${baseUrl}/api/dashboard?date=2026-12-07`).then((response) => response.json())
  const checkedHabit = checkedDashboard.habits.find((habit) => habit.id === created.id)
  assert.equal(checkedHabit.completed, true)
  assert.equal(checkedHabit.streak, 2)
  assert.equal(checkedDashboard.completed, 1)

  const calendar = await fetch(`${baseUrl}/api/calendar?month=2026-12`).then((response) => response.json())
  assert.deepEqual(calendar.days, [{ date: '2026-12-06', completed: 1 }, { date: '2026-12-07', completed: 1 }])

  const settings = await fetch(`${baseUrl}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName: 'Sam', remindersEnabled: true, reminderTime: '19:30' }),
  }).then((response) => response.json())
  assert.deepEqual(settings, { displayName: 'Sam', remindersEnabled: true, reminderTime: '19:30' })
  assert.deepEqual(await fetch(`${baseUrl}/api/settings`).then((response) => response.json()), settings)

  const invalidDate = await fetch(`${baseUrl}/api/dashboard?date=2026-02-30`)
  assert.equal(invalidDate.status, 400)
  const invalidHabit = await fetch(`${baseUrl}/api/habits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '   ' }),
  })
  assert.equal(invalidHabit.status, 400)

  const unchecked = await fetch(`${baseUrl}/api/habits/${created.id}/check-in`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ date: '2026-12-07', completed: false }),
  })
  assert.equal(unchecked.status, 200)
  const afterUncheck = await fetch(`${baseUrl}/api/dashboard?date=2026-12-07`).then((response) => response.json())
  assert.equal(afterUncheck.habits.find((habit) => habit.id === created.id).streak, 1)

  const updated = await fetch(`${baseUrl}/api/habits/${created.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Evening reflection', detail: '10 minutes' }),
  })
  assert.equal((await updated.json()).name, 'Evening reflection')
  assert.equal((await fetch(`${baseUrl}/api/habits/${created.id}`, { method: 'DELETE' })).status, 204)
})
