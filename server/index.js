import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const defaultHabits = [
  { name: 'Morning stretch', detail: '10 minutes', icon: 'stretch', tone: 'peach' },
  { name: 'Drink water', detail: '8 glasses', icon: 'drop', tone: 'blue' },
  { name: 'Read a book', detail: '20 pages', icon: 'book', tone: 'lilac' },
  { name: 'Evening walk', detail: '30 minutes', icon: 'walk', tone: 'mint' },
]
const datePattern = /^\d{4}-\d{2}-\d{2}$/
const monthPattern = /^\d{4}-\d{2}$/

function isValidDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

function shiftDate(value, days) {
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function localDate() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function mondayOf(value) {
  const date = new Date(`${value}T00:00:00.000Z`)
  const day = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - day)
  return date.toISOString().slice(0, 10)
}

function initializeDatabase(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS habits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
      detail TEXT NOT NULL DEFAULT 'Daily' CHECK(length(detail) <= 60),
      icon TEXT NOT NULL DEFAULT 'grid',
      tone TEXT NOT NULL DEFAULT 'peach',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS check_ins (
      habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (habit_id, date)
    );
    CREATE INDEX IF NOT EXISTS check_ins_date_idx ON check_ins(date);
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `)

  const count = db.prepare('SELECT COUNT(*) AS count FROM habits').get().count
  if (count === 0) {
    const insert = db.prepare('INSERT INTO habits (name, detail, icon, tone) VALUES (?, ?, ?, ?)')
    for (const habit of defaultHabits) insert.run(habit.name, habit.detail, habit.icon, habit.tone)
  }
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)')
  insertSetting.run('displayName', 'Alex')
  insertSetting.run('remindersEnabled', 'false')
  insertSetting.run('reminderTime', '20:00')
}

function createApp({ dbPath = path.resolve('.data/daily-balance.sqlite'), staticDir } = {}) {
  mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  initializeDatabase(db)
  const app = express()
  app.use(express.json({ limit: '16kb' }))

  app.get('/api/health', (_request, response) => response.json({ status: 'ok' }))

  app.get('/api/dashboard', (request, response) => {
    const date = request.query.date ?? localDate()
    if (!isValidDate(date)) return response.status(400).json({ error: 'date must be a valid YYYY-MM-DD date' })

    const habits = db.prepare(`
      SELECT h.id, h.name, h.detail, h.icon, h.tone,
        EXISTS(SELECT 1 FROM check_ins c WHERE c.habit_id = h.id AND c.date = ?) AS completed
      FROM habits h ORDER BY h.id
    `).all(date).map((habit) => {
      const completedDates = new Set(db.prepare(
        'SELECT date FROM check_ins WHERE habit_id = ? AND date <= ? ORDER BY date DESC',
      ).all(habit.id, date).map((row) => row.date))
      let cursor = completedDates.has(date) ? date : shiftDate(date, -1)
      let streak = 0
      while (completedDates.has(cursor)) {
        streak += 1
        cursor = shiftDate(cursor, -1)
      }
      return { ...habit, completed: Boolean(habit.completed), streak }
    })

    const weekStart = mondayOf(date)
    const weekDays = Array.from({ length: 7 }, (_unused, index) => {
      const day = shiftDate(weekStart, index)
      const completedCount = db.prepare('SELECT COUNT(*) AS count FROM check_ins WHERE date = ?').get(day).count
      return {
        date: day,
        label: new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00.000Z`)),
        completed: completedCount,
        percent: habits.length ? Math.round((completedCount / habits.length) * 100) : 0,
      }
    })
    const completedToday = habits.filter((habit) => habit.completed).length
    const completedTotal = db.prepare('SELECT COUNT(*) AS count FROM check_ins WHERE date BETWEEN ? AND ?')
      .get(weekStart, shiftDate(weekStart, 6)).count

    return response.json({
      date,
      habits,
      completed: completedToday,
      progress: habits.length ? Math.round((completedToday / habits.length) * 100) : 0,
      week: { start: weekStart, end: shiftDate(weekStart, 6), days: weekDays, completed: completedTotal },
    })
  })

  app.get('/api/calendar', (request, response) => {
    const month = request.query.month
    if (typeof month !== 'string' || !monthPattern.test(month)) {
      return response.status(400).json({ error: 'month must use YYYY-MM format' })
    }
    const [year, monthNumber] = month.split('-').map(Number)
    if (monthNumber < 1 || monthNumber > 12) return response.status(400).json({ error: 'month is invalid' })
    const start = `${month}-01`
    const end = `${year}-${String(monthNumber).padStart(2, '0')}-${String(new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()).padStart(2, '0')}`
    const days = db.prepare(`
      SELECT date, COUNT(*) AS completed
      FROM check_ins WHERE date BETWEEN ? AND ? GROUP BY date
    `).all(start, end)
    return response.json({ month, days })
  })

  app.get('/api/settings', (_request, response) => {
    const rows = db.prepare('SELECT key, value FROM settings').all()
    const settings = Object.fromEntries(rows.map(({ key, value }) => [key, value]))
    return response.json({
      displayName: settings.displayName,
      remindersEnabled: settings.remindersEnabled === 'true',
      reminderTime: settings.reminderTime,
    })
  })

  app.put('/api/settings', (request, response) => {
    const { displayName, remindersEnabled, reminderTime } = request.body ?? {}
    if (typeof displayName !== 'string' || displayName.trim().length < 1 || displayName.trim().length > 40) {
      return response.status(400).json({ error: 'displayName must be between 1 and 40 characters' })
    }
    if (typeof remindersEnabled !== 'boolean') return response.status(400).json({ error: 'remindersEnabled must be a boolean' })
    if (typeof reminderTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)) {
      return response.status(400).json({ error: 'reminderTime must use HH:MM format' })
    }
    const update = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    update.run('displayName', displayName.trim())
    update.run('remindersEnabled', String(remindersEnabled))
    update.run('reminderTime', reminderTime)
    return response.json({ displayName: displayName.trim(), remindersEnabled, reminderTime })
  })

  app.post('/api/habits', (request, response) => {
    const { name, detail = 'Daily' } = request.body ?? {}
    if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 80) {
      return response.status(400).json({ error: 'name must be between 1 and 80 characters' })
    }
    if (typeof detail !== 'string' || detail.trim().length > 60) {
      return response.status(400).json({ error: 'detail must be 60 characters or fewer' })
    }
    const palette = [
      { icon: 'grid', tone: 'peach' }, { icon: 'drop', tone: 'blue' },
      { icon: 'book', tone: 'lilac' }, { icon: 'walk', tone: 'mint' },
    ]
    const count = db.prepare('SELECT COUNT(*) AS count FROM habits').get().count
    const style = palette[count % palette.length]
    const result = db.prepare('INSERT INTO habits (name, detail, icon, tone) VALUES (?, ?, ?, ?)')
      .run(name.trim(), detail.trim() || 'Daily', style.icon, style.tone)
    return response.status(201).json({ id: Number(result.lastInsertRowid), name: name.trim(), detail: detail.trim() || 'Daily', ...style, completed: false, streak: 0 })
  })

  app.patch('/api/habits/:id/check-in', (request, response) => {
    const id = Number(request.params.id)
    const { date = localDate(), completed } = request.body ?? {}
    if (!Number.isSafeInteger(id) || id < 1) return response.status(400).json({ error: 'habit id is invalid' })
    if (!isValidDate(date)) return response.status(400).json({ error: 'date must be a valid YYYY-MM-DD date' })
    if (typeof completed !== 'boolean') return response.status(400).json({ error: 'completed must be a boolean' })
    if (!db.prepare('SELECT 1 FROM habits WHERE id = ?').get(id)) return response.status(404).json({ error: 'habit not found' })

    if (completed) {
      db.prepare('INSERT OR IGNORE INTO check_ins (habit_id, date) VALUES (?, ?)').run(id, date)
    } else {
      db.prepare('DELETE FROM check_ins WHERE habit_id = ? AND date = ?').run(id, date)
    }
    return response.json({ id, date, completed })
  })

  app.patch('/api/habits/:id', (request, response) => {
    const id = Number(request.params.id)
    const { name, detail } = request.body ?? {}
    if (!Number.isSafeInteger(id) || id < 1) return response.status(400).json({ error: 'habit id is invalid' })
    if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 80) {
      return response.status(400).json({ error: 'name must be between 1 and 80 characters' })
    }
    if (typeof detail !== 'string' || detail.trim().length > 60) {
      return response.status(400).json({ error: 'detail must be 60 characters or fewer' })
    }
    const result = db.prepare('UPDATE habits SET name = ?, detail = ? WHERE id = ?')
      .run(name.trim(), detail.trim() || 'Daily', id)
    if (result.changes === 0) return response.status(404).json({ error: 'habit not found' })
    return response.json({ id, name: name.trim(), detail: detail.trim() || 'Daily' })
  })

  app.delete('/api/habits/:id', (request, response) => {
    const id = Number(request.params.id)
    if (!Number.isSafeInteger(id) || id < 1) return response.status(400).json({ error: 'habit id is invalid' })
    const result = db.prepare('DELETE FROM habits WHERE id = ?').run(id)
    if (result.changes === 0) return response.status(404).json({ error: 'habit not found' })
    return response.status(204).end()
  })

  if (staticDir) {
    app.use(express.static(staticDir))
  }

  app.use((error, _request, response, _next) => {
    console.error(error)
    if (error?.status === 400) return response.status(400).json({ error: 'Request body must contain valid JSON' })
    response.status(500).json({ error: 'An unexpected server error occurred' })
  })
  return { app, db }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (isMain) {
  const root = path.resolve('.')
  const { app } = createApp({ staticDir: path.join(root, 'dist') })
  const port = Number(process.env.PORT ?? 3000)
  app.listen(port, '127.0.0.1', () => console.log(`Daily Balance API listening on http://127.0.0.1:${port}`))
}

export { createApp }
