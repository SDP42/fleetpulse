// Shared live data layer for every persona app: REST helpers + one WebSocket with cursor resume and backoff.
import { useEffect, useState, useSyncExternalStore } from 'react'

export const API = import.meta.env.VITE_API_BASE ?? ''

export async function get<T = any>(path: string): Promise<T> {
  const r = await fetch(API + path)
  if (!r.ok) throw Object.assign(new Error(`${r.status}`), { status: r.status, body: await r.json().catch(() => ({})) })
  return r.json()
}

export async function post<T = any>(path: string, body: unknown = {}): Promise<T> {
  const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(`${r.status}`), { status: r.status, body: data })
  return data
}

/** Poll an endpoint; also refetches when the live stream reports a change of the given kinds. */
export function usePoll<T = any>(path: string | null, ms = 3000, refreshOn: string[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const tick = useLiveTick(refreshOn)
  useEffect(() => {
    if (!path) return
    let alive = true
    const load = () =>
      get<T>(path)
        .then((d) => alive && (setData(d), setError(null)))
        .catch((e) => alive && setError(String(e.message || e)))
    load() // immediate (StrictMode re-runs effects; the discarded first result must not delay the page by a full interval)
    const id = setInterval(load, ms)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [path, ms, tick])
  return { data, error }
}

// ---------------------------------------------------------------- live stream (one socket per tab)
type Msg = { type: string; cursor: number; data: any }
type LiveState = { connected: boolean; lastAt: number; counts: Record<string, number>; feed: Msg[]; narration: any }
let state: LiveState = { connected: false, lastAt: 0, counts: {}, feed: [], narration: null }
const subs = new Set<() => void>()
let ws: WebSocket | null = null
let cursor: number | null = null
let backoff = 500

// Every raw stream message, for views that animate individual events (X-Ray, Theatre).
const rawSubs = new Set<(m: Msg) => void>()
export function onLive(fn: (m: Msg) => void) {
  if (!ws) connect()
  rawSubs.add(fn)
  return () => { rawSubs.delete(fn) }
}
export type LiveMsg = Msg

// Subscribers are notified at most every 250 ms. The stream delivers dozens of records a second; notifying React on
// each one kept a blocking update permanently in flight, which starved route transitions (a click changed the URL
// but the new page never rendered until a refresh). State itself is always current; only notifications coalesce.
let notifyTimer: ReturnType<typeof setTimeout> | null = null
function emit(next: Partial<LiveState>, immediate = false) {
  state = { ...state, ...next }
  if (immediate) {
    if (notifyTimer) { clearTimeout(notifyTimer); notifyTimer = null }
    subs.forEach((f) => f())
    return
  }
  if (notifyTimer) return
  notifyTimer = setTimeout(() => {
    notifyTimer = null
    subs.forEach((f) => f())
  }, 250)
}

function connect() {
  const base = API ? API.replace(/^http/, 'ws') : (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host
  ws = new WebSocket(`${base}/api/ws/changes${cursor != null ? `?after=${cursor}` : ''}`)
  ws.onopen = () => {
    backoff = 500
    emit({ connected: true }, true)
  }
  ws.onclose = () => {
    emit({ connected: false }, true)
    setTimeout(connect, (backoff = Math.min(8000, backoff * 2)) + Math.random() * 300)
  }
  ws.onmessage = (e) => {
    const m: Msg = JSON.parse(e.data)
    cursor = m.cursor ?? cursor
    rawSubs.forEach((f) => f(m))
    const counts = { ...state.counts, [m.type]: (state.counts[m.type] || 0) + 1 }
    const feed = ['input', 'alert', 'automation', 'change', 'command', 'broadcast'].includes(m.type)
      ? [m, ...state.feed].slice(0, 60) : state.feed
    emit({ lastAt: Date.now(), counts, feed, narration: m.type === 'narration' ? m.data : state.narration })
  }
}

export function useLive(): LiveState {
  useEffect(() => {
    if (!ws) connect()
  }, [])
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  )
}

/** A number that bumps (throttled) whenever the stream delivers one of the given message kinds. Subscribes only
 *  when kinds are given, so plain polling views never re-render on stream traffic. */
export function useLiveTick(kinds: string[]): number {
  const [tick, setTick] = useState(0)
  const key = kinds.join('|')
  useEffect(() => {
    if (!kinds.length) return
    if (!ws) connect()
    const sig = () => kinds.map((k) => state.counts[k] || 0).join('|')
    let last = sig()
    let timer: ReturnType<typeof setTimeout> | null = null
    const f = () => {
      if (timer || sig() === last) return
      timer = setTimeout(() => { timer = null; last = sig(); setTick((t) => t + 1) }, 600)
    }
    subs.add(f)
    return () => { subs.delete(f); if (timer) clearTimeout(timer) }
  }, [key])
  return tick
}

export const ist = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'

export const bandOf = (R: number, critical?: boolean) =>
  critical || R >= 80 ? 'urgent' : R >= 60 ? 'high' : R >= 35 ? 'monitor' : 'routine'
