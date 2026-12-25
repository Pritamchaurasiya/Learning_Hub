/**
 * RFC 5545 iCalendar (.ics) and Web Calendar Link Generator for LearningHub.
 * Enables seamless 1-click export of university deadlines and exam dates.
 */

export interface CalendarEvent {
  title: string
  /** A study notice with a date but no confirmed start time. */
  allDayIndia?: boolean
  description: string
  startDate: Date | string
  endDate?: Date | string
  location?: string
  url?: string
}

export function indiaDay(value: Date | string) {
  const instant = new Date(value).getTime()
  if (!Number.isFinite(instant)) return undefined
  return new Date(instant + 330 * 60000).toISOString().slice(0, 10).replace(/-/g, '')
}

function nextDay(yyyymmdd: string): string {
  const d = new Date(
    Date.UTC(
      Number(yyyymmdd.slice(0, 4)),
      Number(yyyymmdd.slice(4, 6)) - 1,
      Number(yyyymmdd.slice(6, 8)) + 1
    )
  )
  return d.toISOString().slice(0, 10).replace(/-/g, '')
}

function stripControlChars(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
}

function safeCalendarUrl(raw?: string): string | undefined {
  if (!raw) return undefined
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(raw)) return undefined
  try {
    const parsed = new URL(raw.trim())
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined
    return parsed.href
  } catch {
    return undefined
  }
}

function formatDateToICS(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput
  if (isNaN(d.getTime())) {
    return `${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`
  }
  return `${d.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`
}

function escapeICSText(text: string): string {
  return stripControlChars(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n?|\n/g, '\\n')
}

/**
 * Generates an RFC 5545 compliant .ics calendar string.
 */
export function generateICSContent(event: CalendarEvent): string {
  const startStr = formatDateToICS(event.startDate)
  // Default end date is 1 hour after start
  const endStr = event.endDate
    ? formatDateToICS(event.endDate)
    : formatDateToICS(new Date(new Date(event.startDate).getTime() + 3600000))

  const day = event.allDayIndia ? indiaDay(event.startDate) : undefined
  const safeUrl = safeCalendarUrl(event.url)
  const uid = `lh-${Date.now()}-${Math.random().toString(36).substring(2, 9)}@learninghub.com`
  const nowStr = formatDateToICS(new Date())

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LearningHub//Student Updates Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowStr}`,
    day ? `DTSTART;VALUE=DATE:${day}` : `DTSTART:${startStr}`,
    day ? '' : `DTEND:${endStr}`,
    `SUMMARY:${escapeICSText(event.title)}`,
    `DESCRIPTION:${escapeICSText(event.description)}`,
    event.location ? `LOCATION:${escapeICSText(event.location)}` : '',
    safeUrl ? `URL:${safeUrl}` : '',
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n')
}

/**
 * Triggers a browser download of the generated .ics file.
 */
export function downloadICSFile(filename: string, event: CalendarEvent): void {
  const icsContent = generateICSContent(event)
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.setAttribute('download', filename.endsWith('.ics') ? filename : `${filename}.ics`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Generates a direct Google Calendar web event creation URL.
 */
export function generateGoogleCalendarUrl(event: CalendarEvent): string {
  const day = event.allDayIndia ? indiaDay(event.startDate) : undefined
  const dates = day
    ? `${day}/${nextDay(day)}`
    : `${formatDateToICS(event.startDate)}/${
        event.endDate
          ? formatDateToICS(event.endDate)
          : formatDateToICS(new Date(new Date(event.startDate).getTime() + 3600000))
      }`
  const safeUrl = safeCalendarUrl(event.url)

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: stripControlChars(event.title),
    dates,
    details: `${stripControlChars(event.description)}${safeUrl ? `\n\nOfficial Source: ${safeUrl}` : ''}`,
  })

  if (event.location) {
    params.append('location', stripControlChars(event.location))
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`
}
