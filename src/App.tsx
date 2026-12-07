import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import './App.css'

type Habit = {
  id: number
  name: string
  detail: string
  icon: string
  tone: string
  completed: boolean
  streak: number
}

type WeekDay = { date: string; label: string; completed: number; percent: number }
type DashboardData = {
  date: string
  habits: Habit[]
  completed: number
  progress: number
  week: { start: string; end: string; days: WeekDay[]; completed: number }
}
type Settings = { displayName: string; remindersEnabled: boolean; reminderTime: string }
type CalendarData = { month: string; days: Array<{ date: string; completed: number }> }
type View = 'Today' | 'Habits' | 'Progress' | 'Calendar' | 'Settings'
type HabitDraft = { id?: number; name: string; detail: string }

const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(result?.error ?? `Request failed (${response.status})`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

const Icon = ({ name }: { name: string }) => {
  const paths: Record<string, ReactNode> = {
    home: <><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10.5V21h13V10.5"/><path d="M9.5 21v-6h5v6"/></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
    chart: <><path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></>,
    stretch: <><circle cx="12" cy="4" r="2"/><path d="M10 7l-3 4-4 2M14 7l3 4 4 1M10 7l2 5-3 7M14 7l-2 5 3 7M9 19H6M15 19h3"/></>,
    drop: <path d="M12 3S5.5 11 5.5 15.5a6.5 6.5 0 0 0 13 0C18.5 11 12 3 12 3Z"/>,
    book: <><path d="M4 5.5A3.5 3.5 0 0 1 7.5 2H11v16H7.5A3.5 3.5 0 0 0 4 21.5Z"/><path d="M20 5.5A3.5 3.5 0 0 0 16.5 2H13v16h3.5a3.5 3.5 0 0 1 3.5 3.5Z"/></>,
    walk: <><circle cx="15" cy="4" r="2"/><path d="m13 7-3 5-4 2M13 7l3 5 4 1M10 12l3 4-4 5M13 16l4 5"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z"/><path d="M10 21h4"/></>,
    edit: <><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16Z"/></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/></>,
    chevronLeft: <path d="m15 18-6-6 6-6"/>,
    chevronRight: <path d="m9 18 6-6-6-6"/>,
    close: <path d="m18 6-12 12M6 6l12 12"/>,
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>
}

function App() {
  const [view, setView] = useState<View>('Today')
  const [selectedDate, setSelectedDate] = useState(today)
  const [month, setMonth] = useState(today().slice(0, 7))
  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [calendar, setCalendar] = useState<CalendarData | null>(null)
  const [settings, setSettings] = useState<Settings>({ displayName: '', remindersEnabled: false, reminderTime: '20:00' })
  const [settingsDraft, setSettingsDraft] = useState<Settings>(settings)
  const [loading, setLoading] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [draft, setDraft] = useState<HabitDraft | null>(null)
  const [greeting] = useState(() => {
    const hour = new Date().getHours()
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  })

  const fetchDashboard = useCallback(() => api<DashboardData>(`/api/dashboard?date=${selectedDate}`), [selectedDate])

  useEffect(() => {
    let active = true
    fetchDashboard()
      .then((data) => {
        if (!active) return
        setDashboard(data)
        setError('')
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load your habits.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [fetchDashboard])

  const refresh = async () => {
    try {
      const data = await fetchDashboard()
      setDashboard(data)
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not refresh your habits.')
      throw requestError
    }
  }

  useEffect(() => {
    api<Settings>('/api/settings')
      .then((data) => { setSettings(data); setSettingsDraft(data) })
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Could not load settings.'))
  }, [])

  useEffect(() => {
    if (view !== 'Calendar') return
    api<CalendarData>(`/api/calendar?month=${month}`)
      .then(setCalendar)
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Could not load calendar.'))
  }, [month, view])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3500)
    return () => window.clearTimeout(timer)
  }, [toast])

  const completed = dashboard?.completed ?? 0
  const habits = dashboard?.habits ?? []
  const progress = dashboard?.progress ?? 0
  const monthDate = useMemo(() => new Date(`${month}-01T00:00:00`), [month])
  const monthLabel = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(monthDate)
  const monthDays = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate()
  const monthOffset = (monthDate.getDay() + 6) % 7
  const calendarCounts = new Map((calendar?.days ?? []).map((day) => [day.date, day.completed]))
  const selectedLabel = new Intl.DateTimeFormat('en', {
    weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${selectedDate}T00:00:00.000Z`))
  const toggleHabit = async (habit: Habit) => {
    try {
      await api(`/api/habits/${habit.id}/check-in`, {
        method: 'PATCH',
        body: JSON.stringify({ date: selectedDate, completed: !habit.completed }),
      })
      await refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not update that habit.')
    }
  }

  const saveHabit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!draft) return
    const editing = Boolean(draft.id)
    try {
      await api(editing ? `/api/habits/${draft.id}` : '/api/habits', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({ name: draft.name, detail: draft.detail }),
      })
      setDraft(null)
      setToast(editing ? 'Habit updated.' : 'Habit added.')
      await refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save that habit.')
    }
  }

  const deleteHabit = async (habit: Habit) => {
    if (!window.confirm(`Delete "${habit.name}" and its check-in history?`)) return
    try {
      await api(`/api/habits/${habit.id}`, { method: 'DELETE' })
      setToast('Habit deleted.')
      await refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not delete that habit.')
    }
  }

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSavingSettings(true)
    try {
      const saved = await api<Settings>('/api/settings', { method: 'PUT', body: JSON.stringify(settingsDraft) })
      setSettings(saved)
      setSettingsDraft(saved)
      setToast('Your settings are saved.')
      setError('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save your settings.')
    } finally {
      setSavingSettings(false)
    }
  }

  const openNewHabit = () => setDraft({ name: '', detail: '' })
  const openEditHabit = (habit: Habit) => setDraft({ id: habit.id, name: habit.name, detail: habit.detail })

  const renderHabitList = () => (
    <div className="habit-list">
      {habits.length === 0 && <p className="empty-state">No habits yet. Add one to get started.</p>}
      {habits.map((habit) => (
        <article className={habit.completed ? 'habit-row completed' : 'habit-row'} key={habit.id}>
          <button
            type="button"
            className="habit-toggle"
            onClick={() => void toggleHabit(habit)}
            aria-pressed={habit.completed}
            aria-label={`${habit.completed ? 'Mark incomplete' : 'Complete'} ${habit.name}`}
          >
            <span className={`habit-icon ${habit.tone}`}><Icon name={habit.icon} /></span>
            <span className="habit-copy">
              <strong>{habit.name}</strong>
              <small>{habit.detail}</small>
            </span>
            <span className="streak">{habit.streak} day streak</span>
            <span className="checkmark">{habit.completed ? '✓' : ''}</span>
          </button>
          <div className="habit-actions">
            <button type="button" className="subtle-icon" aria-label={`Edit ${habit.name}`} onClick={() => openEditHabit(habit)}><Icon name="edit" /></button>
            <button type="button" className="subtle-icon delete-icon" aria-label={`Delete ${habit.name}`} onClick={() => void deleteHabit(habit)}><Icon name="trash" /></button>
          </div>
        </article>
      ))}
    </div>
  )

  const renderWeekChart = () => (
    <div className="week-chart">
      {(dashboard?.week.days ?? []).map((day) => (
        <div className="bar-wrap" key={day.date} title={`${day.label}: ${day.percent}%`}>
          <strong>{day.percent}%</strong>
          <div className={`bar ${day.date === selectedDate ? 'selected' : ''}`} style={{ height: `${Math.max(day.percent, 6)}%` }} />
          <span>{day.label.slice(0, 1)}</span>
        </div>
      ))}
    </div>
  )

  const changeMonth = (amount: number) => {
    const date = new Date(`${month}-01T00:00:00`)
    date.setMonth(date.getMonth() + amount)
    setMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`)
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" aria-label="Daily Balance home" onClick={() => { setView('Today'); setSelectedDate(today()) }}>
          <span className="brand-mark"><span /></span><span>Daily Balance</span>
        </button>
        <nav aria-label="Main navigation">
          {([
            ['Today', 'home'], ['Habits', 'grid'], ['Progress', 'chart'], ['Calendar', 'calendar'],
          ] as const).map(([label, icon]) => (
            <button type="button" key={label} className={view === label ? 'nav-item active' : 'nav-item'} onClick={() => setView(label)}>
              <Icon name={icon} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <button type="button" className={view === 'Settings' ? 'nav-item settings active' : 'nav-item settings'} onClick={() => setView('Settings')}>
          <Icon name="settings" /><span>Settings</span>
        </button>
      </aside>

      <main>
        <header className="topbar">
          <div>
            <p className="eyebrow">{selectedLabel.toUpperCase()}</p>
            <h1>{greeting}, {settings.displayName || 'there'}</h1>
          </div>
          <div className="header-actions">
            <button
              type="button"
              className="icon-button"
              aria-label="Reminder status"
              onClick={() => setToast(settings.remindersEnabled ? `Your daily reminder is set for ${settings.reminderTime}.` : 'Turn on a daily reminder in Settings.')}
            ><Icon name="bell" /><span className={settings.remindersEnabled ? 'notification-dot enabled' : 'notification-dot'} /></button>
            <button type="button" className="avatar" aria-label="Open settings" onClick={() => setView('Settings')}>{(settings.displayName || 'A').slice(0, 1).toUpperCase()}</button>
          </div>
        </header>

        <section className="page-content">
          {error && <div className="error-banner" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Dismiss error"><Icon name="close" /></button></div>}
          {loading && <p className="loading-state">Loading your habits…</p>}
          {!loading && view === 'Today' && (
            <div className="dashboard">
              <div className="main-column">
                <article className="progress-card">
                  <div className="progress-copy"><p>{selectedDate === today() ? "Today's progress" : 'Selected day progress'}</p><strong>{completed} of {habits.length} habits</strong></div>
                  <div className="progress-ring" style={{ '--progress': `${progress * 3.6}deg` } as CSSProperties}>
                    <div><strong>{progress}%</strong><span>complete</span></div>
                  </div>
                </article>
                <section className="habits-section">
                  <div className="section-heading"><h2>My habits</h2><button type="button" className="add-button" onClick={openNewHabit}><Icon name="plus" /> Add habit</button></div>
                  {renderHabitList()}
                </section>
              </div>
              <aside className="insights-column">
                <article className="week-card">
                  <div className="card-heading"><h2>This week</h2><span>{dashboard?.week.start.slice(5)} – {dashboard?.week.end.slice(5)}</span></div>
                  {renderWeekChart()}
                </article>
                <article className="quote-card"><span className="quote-mark">“</span><p>Small steps every day lead to remarkable results.</p></article>
              </aside>
            </div>
          )}

          {!loading && view === 'Habits' && (
            <section className="content-card">
              <div className="section-heading"><div><p className="eyebrow">YOUR ROUTINE</p><h2>Habits for {selectedLabel}</h2></div><button type="button" className="add-button" onClick={openNewHabit}><Icon name="plus" /> Add habit</button></div>
              {renderHabitList()}
            </section>
          )}

          {!loading && view === 'Progress' && (
            <section className="content-card">
              <p className="eyebrow">YOUR CONSISTENCY</p><h2>Weekly progress</h2>
              <p className="view-description">You have completed {dashboard?.week.completed ?? 0} habit check-ins this week.</p>
              <article className="week-card progress-week"><div className="card-heading"><h2>This week</h2><span>{dashboard?.week.start} – {dashboard?.week.end}</span></div>{renderWeekChart()}</article>
              <div className="stat-grid"><article className="stat-card"><span>Habits today</span><strong>{completed}/{habits.length}</strong></article><article className="stat-card"><span>Today's completion</span><strong>{progress}%</strong></article><article className="stat-card"><span>Active habits</span><strong>{habits.length}</strong></article></div>
            </section>
          )}

          {!loading && view === 'Calendar' && (
            <section className="content-card calendar-card">
              <div className="section-heading">
                <div><p className="eyebrow">LOOK BACK</p><h2>{monthLabel}</h2></div>
                <div className="month-controls"><button type="button" className="subtle-icon" aria-label="Previous month" onClick={() => changeMonth(-1)}><Icon name="chevronLeft" /></button><button type="button" className="subtle-icon" aria-label="Next month" onClick={() => changeMonth(1)}><Icon name="chevronRight" /></button></div>
              </div>
              <div className="calendar-grid">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span className="calendar-weekday" key={day}>{day}</span>)}
                {Array.from({ length: monthOffset }, (_unused, index) => <span className="calendar-blank" key={`blank-${index}`} />)}
                {Array.from({ length: monthDays }, (_unused, index) => {
                  const day = index + 1
                  const date = `${month}-${String(day).padStart(2, '0')}`
                  const count = calendarCounts.get(date) ?? 0
                  return <button type="button" key={date} className={`calendar-day ${date === selectedDate ? 'selected' : ''} ${count ? 'has-checkins' : ''}`} onClick={() => { setSelectedDate(date); setView('Habits') }}><span>{day}</span>{count > 0 && <small>{count} done</small>}</button>
                })}
              </div>
              <p className="calendar-hint">Choose a day to view or update its check-ins.</p>
            </section>
          )}

          {!loading && view === 'Settings' && (
            <section className="content-card settings-card">
              <p className="eyebrow">MAKE IT YOURS</p><h2>Settings</h2>
              <form className="settings-form" onSubmit={(event) => void saveSettings(event)}>
                <label htmlFor="display-name">Your name</label>
                <input id="display-name" maxLength={40} required value={settingsDraft.displayName} onChange={(event) => setSettingsDraft({ ...settingsDraft, displayName: event.target.value })} />
                <div className="reminder-setting"><div><strong>Daily reminder</strong><small>Show your preferred reminder time in the app.</small></div><input aria-label="Enable daily reminder" type="checkbox" checked={settingsDraft.remindersEnabled} onChange={(event) => setSettingsDraft({ ...settingsDraft, remindersEnabled: event.target.checked })} /></div>
                <label htmlFor="reminder-time">Reminder time</label>
                <input id="reminder-time" type="time" value={settingsDraft.reminderTime} onChange={(event) => setSettingsDraft({ ...settingsDraft, reminderTime: event.target.value })} />
                <button className="submit-button" type="submit" disabled={savingSettings}>{savingSettings ? 'Saving…' : 'Save settings'}</button>
              </form>
            </section>
          )}
        </section>
      </main>

      {draft && (
        <div className="modal-backdrop" onMouseDown={() => setDraft(null)}>
          <form className="habit-modal" onSubmit={(event) => void saveHabit(event)} onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-heading"><h2>{draft.id ? 'Edit habit' : 'Add a new habit'}</h2><button type="button" aria-label="Close dialog" onClick={() => setDraft(null)}><Icon name="close" /></button></div>
            <label htmlFor="habit-name">Habit name</label>
            <input id="habit-name" maxLength={80} required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Practice gratitude" autoFocus />
            <label htmlFor="habit-detail">Goal or reminder</label>
            <input id="habit-detail" maxLength={60} value={draft.detail} onChange={(event) => setDraft({ ...draft, detail: event.target.value })} placeholder="e.g. 10 minutes" />
            <button className="submit-button" type="submit">{draft.id ? 'Save changes' : 'Add habit'}</button>
          </form>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}

export default App
