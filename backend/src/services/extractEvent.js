import { load } from 'cheerio'
import { TZ } from '../config/timezone.js'
import { pageText, researchedEventFields, researchEventDetails } from './geminiResearch.js'
import { safeFetchPage } from './safeFetch.js'
import { normalizeEventType } from './eventType.js'
import { finalizeImport } from './importReview.js'
import { registrationStatusFromPage } from './registrationStatus.js'
import { extractJsonLdImageUrls, isLikelyNonBannerImageUrl, selectBestBannerUrl } from './bannerSelection.js'

const text = (value) => typeof value === 'string' && value.trim() ? value.trim() : null
const defaultGeminiModel = 'gemini-3.8-flash'
const eventTimezone = TZ

function safeGeminiError(error) {
  let apiError = {}
  try {
    apiError = JSON.parse(error?.message).error || {}
  } catch {
    apiError = {}
  }

  const apiKey = process.env.GEMINI_API_KEY
  const redact = (value) => {
    let safeValue = String(value ?? '')
    if (apiKey) safeValue = safeValue.replaceAll(apiKey, '[REDACTED]')
    return safeValue
      .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED]')
      .replace(/(api[_-]?key|authorization|bearer)\s*[:=]\s*[^\s,;]+/ig, '$1=[REDACTED]')
      .slice(0, 2000)
  }

  return {
    name: redact(error?.name || 'Error'),
    status: error?.status || apiError.code || null,
    code: apiError.status || error?.code || null,
    message: redact(apiError.message || error?.message || String(error) || 'Unknown Gemini error'),
    details: apiError.details ? redact(JSON.stringify(apiError.details)) : undefined,
  }
}

export function publicUrl(value, baseUrl) {
  if (!value) return null
  try {
    const url = new URL(value, baseUrl)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

function scalar(value) {
  if (typeof value === 'string') return text(value)
  if (value && typeof value === 'object') return text(value.name) || text(value['@id']) || null
  return null
}

function findEventJsonLd($) {
  const candidates = []
  $('script[type="application/ld+json"]').each((_index, element) => {
    try {
      const value = JSON.parse($(element).text())
      const entries = Array.isArray(value) ? value : value['@graph'] || [value]
      for (const entry of entries) {
        if (entry && typeof entry === 'object') {
          const types = Array.isArray(entry['@type']) ? entry['@type'] : [entry['@type']]
          if (types.some((type) => /event$/i.test(type || ''))) candidates.push(entry)
        }
      }
    } catch {
      // Invalid JSON-LD is ignored; other public metadata may still be usable.
    }
  })
  return candidates[0] || null
}

function getMeta($, names) {
  for (const name of names) {
    const value = $(`meta[property="${name}"], meta[name="${name}"]`).first().attr('content')
    if (text(value)) return text(value)
  }
  return null
}

function itempropDate($, name) {
  const element = $(`[itemprop="${name}"]`).first()
  return text(element.attr('datetime')) || text(element.attr('content')) || text(element.text())
}

function validDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function instantParts(value, timezone = eventTimezone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value)).map(({ type, value: partValue }) => [type, partValue]))
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  }
}

function toEventTimezone(date, time, sourceTimezone) {
  const instant = validLocalDateTime(date, time, sourceTimezone || eventTimezone)
  return instant ? { ...instantParts(instant), startAt: instant } : null
}

export function parseEventDate(value, sourceTimezone) {
  if (typeof value !== 'string') return { date: null, time: null, startAt: null }
  const normalized = value.trim().replace(/\s*\(?\s*IST\s*\)?$/i, '').trim()
  const iso = normalized.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(?:(Z|[+-]\d{2}:?\d{2})|\s*(AM|PM))?)?$/i)
  if (iso) {
    const [, yearText, monthText, dayText, hourText, minuteText, secondText, , offset, meridiem] = iso
    const year = Number(yearText)
    const month = Number(monthText)
    const day = Number(dayText)
    let hour = hourText == null ? null : Number(hourText)
    const minute = minuteText == null ? null : Number(minuteText)
    const second = secondText == null ? 0 : Number(secondText)
    if (meridiem && hour != null) {
      if (hour < 1 || hour > 12) return { date: null, time: null, startAt: null }
      hour = hour % 12 + (meridiem.toUpperCase() === 'PM' ? 12 : 0)
    }
    if (!validDate(year, month, day) || (hour != null && (hour > 23 || minute > 59 || second > 59))) {
      return { date: null, time: null, startAt: null }
    }
    if (offset && offset.toUpperCase() !== 'Z') {
      const offsetParts = offset.slice(1).replace(':', '')
      if (Number(offsetParts.slice(0, 2)) > 23 || Number(offsetParts.slice(2)) > 59) {
        return { date: null, time: null, startAt: null }
      }
    }
    const sourceDate = `${yearText}-${monthText}-${dayText}`
    const sourceTime = hour == null ? null : `${String(hour).padStart(2, '0')}:${minuteText}`
    const timestamp = hourText != null && offset
      ? Date.parse(normalized.replace(' ', 'T'))
      : Number.NaN
    if (!Number.isNaN(timestamp)) {
      const local = instantParts(timestamp)
      return { ...local, startAt: new Date(timestamp).toISOString() }
    }
    if (sourceTime) {
      return toEventTimezone(sourceDate, sourceTime, sourceTimezone)
        || { date: sourceDate, time: null, startAt: null }
    }
    return {
      date: sourceDate,
      time: sourceTime,
      startAt: null,
    }
  }

  const human = normalized.match(/^(?:(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2}),?\s+(\d{4})|(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{4}))(?:,?\s+(\d{1,2}):(\d{2})\s*(AM|PM)?)?$/i)
  if (!human) return { date: null, time: null, startAt: null }
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  const monthName = human[1] || human[5]
  const year = Number(human[3] || human[7])
  const month = months.indexOf(monthName.slice(0, 3).toLowerCase()) + 1
  const day = Number(human[2] || human[4])
  if (!validDate(year, month, day)) return { date: null, time: null, startAt: null }
  let hour = human[7] == null ? null : Number(human[7])
  const minute = human[8] == null ? null : Number(human[8])
  if (human[9]) hour = hour % 12 + (human[9].toUpperCase() === 'PM' ? 12 : 0)
  if (hour != null && (hour > 23 || minute > 59)) return { date: null, time: null, startAt: null }
  const sourceDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const sourceTime = hour == null ? null : `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  if (sourceTime) {
    return toEventTimezone(sourceDate, sourceTime, sourceTimezone)
      || { date: sourceDate, time: null, startAt: null }
  }
  return { date: sourceDate, time: null, startAt: null }
}

function normalizeDate(value) {
  return parseEventDate(value).startAt
}

function localDateParts(value, sourceTimezone) {
  const { date, time } = parseEventDate(value, sourceTimezone)
  return { date, time }
}

function validTimezone(value) {
  const timezone = text(value)
  if (!timezone) return null
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone })
    return timezone
  } catch {
    return null
  }
}

export function platformFromUrl(value) {
  const host = new URL(value).hostname.replace(/^www\./, '').toLowerCase()
  if (host === 'lu.ma' || host.endsWith('.lu.ma')) return 'Luma'
  if (host === 'meetup.com' || host.endsWith('.meetup.com')) return 'Meetup'
  if (host === 'eventbrite.com' || host.endsWith('.eventbrite.com')) return 'Eventbrite'
  return host
}

const REGISTRATION_LINK_TEXT = /\b(?:register(?:\s+now|\s+here)?|rsvp(?:\s+now)?|book\s*(?:now|tickets?|seats?)|buy\s*tickets?|get\s*tickets?|apply\s*(?:now|here)|join\s*event|enroll\s*now)\b/i

function extractRegistrationUrlFromDom($, finalUrl) {
  let matched = null
  $('a[href]').each((_index, element) => {
    if (matched) return
    const $el = $(element)
    if ($el.closest('nav, footer').length > 0) return
    const label = text($el.text()) || text($el.attr('aria-label')) || text($el.attr('title')) || ''
    if (!REGISTRATION_LINK_TEXT.test(label)) return
    const href = publicUrl($el.attr('href'), finalUrl)
    if (!href) return
    try {
      const parsed = new URL(href)
      if (/^\/(?:discover|explore|login|signin|sign-in|signup|sign-up|membership|about|contact|privacy|terms)\/?$/i.test(parsed.pathname)) {
        return
      }
      matched = href
    } catch {
      // Ignore malformed URLs
    }
  })
  return matched
}

export function extractJsonLdDatesFromHtml(html) {
  if (!html || typeof html !== 'string') return { hasJsonLd: false, start: null, end: null, rawStart: null, rawEnd: null }
  const $ = load(html)
  const jsonLd = findEventJsonLd($)
  if (!jsonLd) return { hasJsonLd: false, start: null, end: null, rawStart: null, rawEnd: null }
  const rawStart = text(jsonLd.startDate)
  const rawEnd = text(jsonLd.endDate)
  const start = rawStart ? parseEventDate(rawStart, eventTimezone) : null
  const end = rawEnd ? parseEventDate(rawEnd, eventTimezone) : null
  return {
    hasJsonLd: Boolean(rawStart || rawEnd),
    rawStart,
    rawEnd,
    start: start?.date ? start : null,
    end: end?.date ? end : null,
  }
}

function findNextDataEventDates(obj, depth = 0) {
  if (depth > 8 || !obj || typeof obj !== 'object') return null
  if (typeof obj.start_at === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(obj.start_at)) {
    const endAt = typeof obj.end_at === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(obj.end_at)
      ? obj.end_at
      : null
    return { rawStart: obj.start_at, rawEnd: endAt }
  }
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const found = findNextDataEventDates(item, depth + 1)
      if (found) return found
    }
    return null
  }
  const keys = Object.keys(obj)
  keys.sort((a, b) => {
    const score = (k) => (k === 'event' ? 0 : k === 'data' ? 1 : k === 'initialData' ? 2 : k === 'pageProps' ? 3 : 4)
    return score(a) - score(b)
  })
  for (const key of keys) {
    const found = findNextDataEventDates(obj[key], depth + 1)
    if (found) return found
  }
  return null
}

export function extractNextDataDatesFromHtml(html) {
  if (!html || typeof html !== 'string') return { hasNextData: false, start: null, end: null, rawStart: null, rawEnd: null }
  const $ = load(html)
  const scriptText = $('script#__NEXT_DATA__').text()
  if (!scriptText) return { hasNextData: false, start: null, end: null, rawStart: null, rawEnd: null }
  try {
    const parsed = JSON.parse(scriptText)
    const found = findNextDataEventDates(parsed)
    if (!found) return { hasNextData: false, start: null, end: null, rawStart: null, rawEnd: null }
    const start = parseEventDate(found.rawStart, eventTimezone)
    const end = found.rawEnd ? parseEventDate(found.rawEnd, eventTimezone) : null
    return {
      hasNextData: Boolean(start?.date || end?.date),
      rawStart: found.rawStart,
      rawEnd: found.rawEnd,
      start: start?.date ? start : null,
      end: end?.date ? end : null,
    }
  } catch {
    return { hasNextData: false, start: null, end: null, rawStart: null, rawEnd: null }
  }
}

export function parseEventHtml(html, sourceUrl, finalUrl = sourceUrl) {
  const $ = load(html)
  const jsonLd = findEventJsonLd($)
  const title = text(jsonLd?.name) || getMeta($, ['og:title', 'twitter:title']) || text($('h1').first().text()) || text($('title').text())
  const description = text(jsonLd?.description) || getMeta($, ['og:description', 'description', 'twitter:description'])
  const jsonLdImages = extractJsonLdImageUrls(jsonLd?.image)
  const itempropImage = $('[itemprop="image"]').attr('content') || $('[itemprop="image"]').attr('src') || null
  const metaImages = [
    getMeta($, ['og:image:secure_url']),
    getMeta($, ['og:image']),
    getMeta($, ['twitter:image']),
  ]
  const posterDomImages = $('img[class*="poster" i], img[class*="event-banner" i], img[alt*="poster" i], img[data-testid*="poster" i]')
    .map((_, el) => $(el).attr('src') || $(el).attr('data-src'))
    .get()
    .slice(0, 5)
  const location = jsonLd?.location
  const eventLocation = Array.isArray(location) ? location[0] : location
  const address = typeof eventLocation?.address === 'string'
    ? eventLocation.address
    : eventLocation?.address && typeof eventLocation.address === 'object'
      ? [eventLocation.address.streetAddress, eventLocation.address.addressLocality, eventLocation.address.addressRegion, eventLocation.address.postalCode, eventLocation.address.addressCountry].filter(Boolean).join(', ')
      : null
  const rawOrganizer = jsonLd?.organizer
  const organizer = Array.isArray(rawOrganizer) ? rawOrganizer[0] : rawOrganizer
  const offers = Array.isArray(jsonLd?.offers) ? jsonLd.offers : jsonLd?.offers ? [jsonLd.offers] : []
  const offer = offers[0]
  const registrationUrl = offer?.url || extractRegistrationUrlFromDom($, finalUrl)
  const price = offer?.price != null && String(offer.price).trim() ? Number(offer.price) : Number.NaN
  const jsonLdFeeType = Number.isFinite(price)
    ? (price === 0 ? 'free' : 'paid')
    : typeof jsonLd?.isAccessibleForFree === 'boolean'
      ? (jsonLd.isAccessibleForFree ? 'free' : 'paid')
      : null
  const organizerLogo = typeof organizer?.logo === 'string' ? organizer.logo : organizer?.logo?.url || organizer?.logo?.contentUrl
  const startValue = text(jsonLd?.startDate) || itempropDate($, 'startDate') || getMeta($, ['event:start_time', 'og:start_time', 'event:start_date', 'startDate'])
  const endValue = text(jsonLd?.endDate) || itempropDate($, 'endDate') || getMeta($, ['event:end_time', 'og:end_time', 'event:end_date', 'endDate'])
  const eventSchedule = Array.isArray(jsonLd?.eventSchedule) ? jsonLd.eventSchedule[0] : jsonLd?.eventSchedule
  const sourceTimezone = validTimezone(
    eventSchedule?.scheduleTimezone
      || jsonLd?.timeZone
      || itempropDate($, 'timeZone')
      || getMeta($, ['event:timezone', 'event:timeZone', 'timezone', 'timeZone', 'event_timezone']),
  )
  const start = parseEventDate(startValue, sourceTimezone)
  const end = parseEventDate(endValue, sourceTimezone)
  // Source dates without an offset or explicit source timezone are assumed to be in Hyderabad local time.
  const timezone = eventTimezone
  const banner = selectBestBannerUrl(
    [...jsonLdImages, itempropImage, ...metaImages, ...posterDomImages],
    { baseUrl: finalUrl, organizerLogoUrl: organizerLogo },
  )
  const performers = Array.isArray(jsonLd?.performer) ? jsonLd.performer : jsonLd?.performer ? [jsonLd.performer] : []
  const subEvents = Array.isArray(jsonLd?.subEvent) ? jsonLd.subEvent : jsonLd?.subEvent ? [jsonLd.subEvent] : []
  const rawSponsors = Array.isArray(jsonLd?.sponsor) ? jsonLd.sponsor : jsonLd?.sponsor ? [jsonLd.sponsor] : []
  const speakers = performers.map((speaker) => ({
    name: scalar(speaker),
    role: text(speaker.jobTitle),
    organization: scalar(speaker.worksFor),
    biography: text(speaker.description),
    image_url: typeof speaker.image === 'string' ? speaker.image : speaker.image?.url || null,
  })).filter((speaker) => speaker.name)
  const agendaItems = subEvents.map((item) => ({
    title: text(item.name),
    description: text(item.description),
    start_time: localDateParts(item.startDate, sourceTimezone).time,
    end_time: localDateParts(item.endDate, sourceTimezone).time,
    speaker_name: scalar(item.performer),
  })).filter((item) => item.title)
  const sponsors = rawSponsors.map((sponsor) => ({
    name: scalar(sponsor),
    website: typeof sponsor?.url === 'string' ? sponsor.url : null,
    logo_url: typeof sponsor?.logo === 'string' ? sponsor.logo : sponsor?.logo?.url || null,
  })).filter((sponsor) => sponsor.name)
  const missingFields = [
    !title && 'name',
    !start.date && 'start_date',
    !start.time && 'start_time',
    !end.date && 'end_date',
    !end.time && 'end_time',
    !description && 'description',
    !registrationUrl && 'registration_url',
    !banner && 'banner_url',
  ].filter(Boolean)
  const sourceEventType = normalizeEventType(scalar(jsonLd?.eventType) || scalar(jsonLd?.category) || scalar(jsonLd?.['@type']))
  const fields = {
    name: title,
    description,
    start_at: start.startAt,
    end_at: end.startAt,
    start_date: start.date,
    start_time: start.time,
    end_date: end.date,
    end_time: end.time,
    timezone,
    // schema.org types such as "BusinessEvent" are mapped onto the product vocabulary or dropped.
    event_type: sourceEventType,
    attendance_mode: /online/i.test(jsonLd?.eventAttendanceMode || '')
      ? 'online'
      : /mixed/i.test(jsonLd?.eventAttendanceMode || '')
        ? 'mixed'
        : /offline/i.test(jsonLd?.eventAttendanceMode || '') ? 'offline' : null,
    venue_name: scalar(eventLocation),
    address: text(address),
    city: text(eventLocation?.address?.addressLocality),
    organizer_name: scalar(organizer),
    organizer_website: typeof organizer?.url === 'string' ? organizer.url : null,
    organizer_logo_url: organizerLogo,
    speakers,
    agenda_items: agendaItems,
    sponsors,
    registration_url: text(registrationUrl),
    registration_fee_type: jsonLdFeeType,
    registration_amount: Number.isFinite(price) ? price : null,
    registration_currency: 'INR',
    registration_deadline: normalizeDate(offer?.validThrough || offer?.availabilityEnds),
    // Decided in finalizeImport from page labels, metadata and the deadline; never guessed here.
    registration_status: null,
    banner_url: banner,
    original_banner_url: banner,
    source_url: sourceUrl,
    source_platform: platformFromUrl(sourceUrl),
    source_title: text($('title').text()) || getMeta($, ['og:title']),
  }
  for (const key of ['banner_url', 'original_banner_url', 'organizer_website', 'organizer_logo_url', 'registration_url']) {
    fields[key] = publicUrl(fields[key], finalUrl)
  }
  for (const speaker of speakers) {
    speaker.image_url = publicUrl(speaker.image_url, finalUrl)
  }
  for (const sponsor of sponsors) {
    sponsor.website = publicUrl(sponsor.website, finalUrl)
    sponsor.logo_url = publicUrl(sponsor.logo_url, finalUrl)
  }
  const warnings = []
  if (!start.date) warnings.push({ field: 'start_date', message: startValue ? 'The start date on the page could not be parsed; enter it manually.' : 'No event start date was found on the page.' })
  if (!start.time) warnings.push({
    field: 'start_time',
    message: start.date && startValue && sourceTimezone
      ? 'The source start time could not be converted unambiguously from its timezone. Confirm it on the source page and enter the Hyderabad-local time.'
      : start.date ? 'No event start time was found; enter it manually if known.' : 'The start time could not be determined without a start date.',
  })
  if (!end.date) warnings.push({ field: 'end_date', message: endValue ? 'The event end date on the page could not be parsed; enter it manually.' : 'No event end date was found on the page.' })
  if (!end.time) warnings.push({ field: 'end_time', message: end.date ? 'No event end time was found; enter it manually if known.' : 'No event end time was found on the page.' })
  return {
    fields,
    // Evidence for decisions taken in finalizeImport; removed before the result leaves the server.
    signals: {
      registration_page: registrationStatusFromPage($),
      registration_metadata: text(offer?.availability),
      page_text: pageText(html),
    },
    field_provenance: {
      ...(sourceEventType ? { event_type: { method: 'source_metadata', source_url: finalUrl } } : {}),
      timezone: sourceTimezone
        ? { method: 'source_metadata', source_url: finalUrl }
        : { method: 'default', timezone: eventTimezone },
    },
    missing_fields: missingFields,
    warnings,
    extracted_field_count: Object.values(fields).filter((value) => value !== null && value !== '' && (!Array.isArray(value) || value.length > 0)).length,
    extracted_at: new Date().toISOString(),
  }
}

export function validLocalDateTime(date, time, timezone) {
  if (!date || !time || !timezone) return null
  try {
    const [year, month, day] = date.split('-').map(Number)
    const [hour, minute] = time.split(':').map(Number)
    const target = Date.UTC(year, month - 1, day, hour, minute)
    const formatter = new Intl.DateTimeFormat('en', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    let guess = target
    let converged = false
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(guess)).map(({ type, value }) => [type, value]))
      const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute))
      const adjustment = target - represented
      if (adjustment === 0) {
        converged = true
        break
      }
      guess += adjustment
    }
    if (!converged) return null
    const matches = new Set()
    const searchStep = 15 * 60 * 1000
    for (let offset = -4 * 60 * 60 * 1000; offset <= 4 * 60 * 60 * 1000; offset += searchStep) {
      const candidate = guess + offset
      const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map(({ type, value }) => [type, value]))
      const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute))
      if (represented === target) matches.add(candidate)
      if (matches.size > 1) return null
    }
    if (matches.size === 1) return new Date([...matches][0]).toISOString()
  } catch {
    return null
  }
  return null
}

function mergeResearchResult(extraction, research, sourceUrl, finalUrl) {
  const fields = { ...extraction.fields }
  const provenance = {}
  const warnings = [...extraction.warnings]
  const missing = new Set(extraction.missing_fields)
  const requiredFields = new Set(['start_date', 'start_time'])

  // Event type and registration status are decided in finalizeImport, weighing the
  // model's reading against page labels and metadata, so they are not merged here.
  const signals = {
    ...extraction.signals,
    ai_event_type: research.fields.event_type || null,
    ai_registration_status: research.fields.registration_status || null,
  }
  for (const field of researchedEventFields) {
    if (field === 'event_type' || field === 'registration_status') continue
    const value = research.fields[field]
    if (value == null || value === '' || (Array.isArray(value) && value.length === 0)) continue
    if (['organizer_website', 'registration_url', 'banner_url'].includes(field)) {
      const safe = publicUrl(value, finalUrl)
      if (!safe) continue
      if (field === 'banner_url' && isLikelyNonBannerImageUrl(safe, { organizerLogoUrl: fields.organizer_logo_url })) continue
      research.fields[field] = safe
    }
    if (field === 'speakers' || field === 'sponsors') {
      const urlKeys = field === 'speakers' ? ['image_url'] : ['website', 'logo_url']
      research.fields[field] = value.map((item) => {
        const normalized = { ...item }
        for (const key of urlKeys) {
          if (normalized[key]) normalized[key] = publicUrl(normalized[key], finalUrl)
        }
        return normalized
      })
    }
    if (field === 'registration_deadline') {
      const parsed = parseEventDate(value)
      const normalized = parsed.startAt || validLocalDateTime(parsed.date, parsed.time, fields.timezone)
      if (!normalized) continue
      research.fields[field] = normalized
    }
    if (field === 'timezone') {
      continue
    }
    if (fields[field] != null && fields[field] !== '' && JSON.stringify(fields[field]) !== JSON.stringify(value)) {
      warnings.push({
        field,
        message: `Structured page metadata and researched information disagree for ${field.replaceAll('_', ' ')}. The original page value was kept; confirm it before publishing.`,
      })
      if (requiredFields.has(field)) missing.add(field)
      continue
    }
    if (fields[field] == null || fields[field] === '' || (Array.isArray(fields[field]) && fields[field].length === 0)) {
      fields[field] = value
      provenance[field] = research.field_provenance[field]
      missing.delete(field)
    }
  }

  if (fields.start_date && fields.start_time && fields.timezone) {
    const startAt = validLocalDateTime(fields.start_date, fields.start_time, fields.timezone)
    if (startAt) fields.start_at = startAt
    else {
      missing.add('start_time')
      warnings.push({ field: 'start_time', message: 'The researched local start time could not be normalized safely in its timezone.' })
    }
  }
  if (fields.end_date && fields.end_time && fields.timezone) {
    const endAt = validLocalDateTime(fields.end_date, fields.end_time, fields.timezone)
    if (endAt) fields.end_at = endAt
    else warnings.push({ field: 'end_time', message: 'The researched local end time could not be normalized safely in its timezone.' })
  }

  const sourceUrls = new Set([sourceUrl, finalUrl, ...research.source_urls])
  return {
    ...extraction,
    signals,
    fields,
    missing_fields: [...missing],
    warnings,
    field_provenance: { ...extraction.field_provenance, ...provenance },
    research: {
      status: research.status,
      model: research.model || null,
      search_grounding_enabled: research.search_grounding_enabled || false,
      search_grounding_used: research.search_grounding_used || false,
      source_urls: [...sourceUrls],
    },
    extracted_field_count: Object.values(fields).filter((value) => value !== null && value !== '' && (!Array.isArray(value) || value.length > 0)).length,
  }
}

export async function extractEventFromUrl(sourceUrl, { research = researchEventDetails, fetchPage = safeFetchPage } = {}) {
  const { html, finalUrl } = await fetchPage(sourceUrl)
  const extraction = parseEventHtml(html, sourceUrl, finalUrl)
  let enhanced
  try {
    enhanced = await research({ html, sourceUrl, finalUrl, existingFields: extraction.fields })
  } catch (error) {
    console.warn('Gemini event research unavailable; continuing with page metadata only.', safeGeminiError(error))
    // Gemini is optional: the import continues with page metadata only.
    const finalized = finalizeImport({
      ...extraction,
      research: { status: 'unavailable', model: process.env.GEMINI_MODEL?.trim() || defaultGeminiModel, source_urls: [sourceUrl, finalUrl] },
      warnings: [...extraction.warnings, { field: 'research', message: 'AI research is unavailable. This import uses only public page metadata.' }],
    })
    if (!finalized.fields.registration_fee_type) finalized.fields.registration_fee_type = 'unknown'
    return finalized
  }
  const finalized = finalizeImport(mergeResearchResult(extraction, enhanced, sourceUrl, finalUrl), enhanced.analysis)
  if (!finalized.fields.registration_fee_type) finalized.fields.registration_fee_type = 'unknown'
  finalized.fields.registration_currency = 'INR'
  return finalized
}
