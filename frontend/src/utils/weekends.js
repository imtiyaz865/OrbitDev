import { TZ } from '../config/timezone.js'

function indiaCalendarParts(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date).map((part) => [part.type, part.value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  }
}

function utcNoonDate(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
}

function addUtcDays(date, days) {
  return new Date(date.getTime() + days * 86_400_000)
}

export function getNextWeekend(referenceDate = new Date()) {
  const { year, month, day } = indiaCalendarParts(referenceDate)
  const today = utcNoonDate(year, month, day)
  const weekday = today.getUTCDay()
  const daysToSaturday = weekday === 6 ? 0 : weekday === 0 ? -1 : 6 - weekday
  const saturday = addUtcDays(today, daysToSaturday)
  const sunday = addUtcDays(saturday, 1)
  return { start: saturday, end: sunday }
}

export function shiftWeekend(weekend, amount) {
  return {
    start: addUtcDays(weekend.start, amount * 7),
    end: addUtcDays(weekend.end, amount * 7),
  }
}

export function localDateString(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function formatWeekendRange(weekend) {
  const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: TZ })
  const shortMonthFmt = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: TZ })
  const dayFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', timeZone: TZ })
  const startMonth = monthFmt.format(weekend.start)
  const endMonth = monthFmt.format(weekend.end)
  return startMonth === endMonth
    ? `${dayFmt.format(weekend.start)}–${dayFmt.format(weekend.end)} ${endMonth}`
    : `${dayFmt.format(weekend.start)} ${shortMonthFmt.format(weekend.start)}–${dayFmt.format(weekend.end)} ${shortMonthFmt.format(weekend.end)}`
}

export function formatEventDate(dateString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString || '')) return ''
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: TZ,
  }).format(new Date(`${dateString}T12:00:00.000Z`))
}

export function isWeekendStartDate(dateString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString || '')) return false
  const day = new Date(`${dateString}T12:00:00.000Z`).getUTCDay()
  return day === 0 || day === 6
}

export function zonedDateTimeToIso(dateString, timeString, timeZone = TZ) {
  if (!dateString || !timeString || !timeZone) return null
  const [year, month, day] = dateString.split('-').map(Number)
  const [hour, minute] = timeString.split(':').map(Number)
  const target = Date.UTC(year, month - 1, day, hour, minute)
  const formatter = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  let guess = target
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(guess)).map((part) => [part.type, part.value]))
    const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute))
    const adjustment = target - represented
    if (adjustment === 0) return new Date(guess).toISOString()
    guess += adjustment
  }
  throw new Error(`That local time does not exist in ${timeZone}.`)
}

export function isoToZonedInput(value, timeZone = TZ) {
  if (!value) return ''
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return value.slice(0, 16)
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en', {
      timeZone: timeZone || TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date).map((part) => [part.type, part.value]))
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
  } catch {
    return value.slice(0, 16)
  }
}
