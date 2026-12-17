export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function sendError(response, error, context = {}) {
  const err = error && typeof error === 'object' ? error : { message: String(error || 'Unknown error') }
  let status = Number.isInteger(err.status) ? err.status : 500
  const duplicateMessage = err.constraint === 'communities_name_lower_unique_idx'
    ? 'A community with that name already exists.'
    : err.constraint === 'communities_slug_unique_idx'
      ? 'A community with that URL slug already exists.'
      : 'An event with that URL slug already exists.'
  const databaseErrors = {
    '22P02': { status: 400, message: 'An event ID or field value has an invalid format.' },
    '23502': { status: 422, message: 'A required field is missing.' },
    '23503': { status: 422, message: 'The selected community could not be found.' },
    '23505': { status: 409, message: duplicateMessage },
    '23514': {
      status: 422,
      message: err.constraint === 'published_event_has_required_fields'
        ? 'A published event must have a name, start date, and IANA timezone.'
        : err.constraint === 'event_end_after_start'
          ? 'The event end timestamp must be on or after its start timestamp.'
          : 'The event does not meet a database requirement. Check its name, date, timezone, and end time.',
    },
    '42501': { status: 503, message: 'The server is not authorized to write this event. Check the backend Supabase configuration.' },
    '42703': { status: 500, message: 'The database schema is missing an expected column. Run pending database migrations.' },
    '42P01': { status: 500, message: 'A required database table is missing. Run pending database migrations.' },
    PGRST116: { status: 404, message: 'The requested record could not be found.' },
    PGRST204: { status: 500, message: 'The database schema is missing an expected column. Run pending database migrations and reload the schema cache.' },
  }
  const databaseError = err.code ? databaseErrors[err.code] : null
  if (databaseError) status = databaseError.status

  const method = context?.method || response?.req?.method || null
  const path = context?.path || response?.req?.originalUrl || response?.req?.path || null
  if (status >= 500) {
    console.error('Request failed:', {
      method,
      path,
      status,
      code: err.code || null,
      message: err.message || 'Unknown error',
      details: err.details || null,
      hint: err.hint || null,
      constraint: err.constraint || null,
      stack: err.stack || null,
    })
  } else if (databaseError) {
    console.warn('Request rejected by database constraint:', {
      method,
      path,
      status,
      code: err.code,
      constraint: err.constraint || null,
    })
  }

  const message = databaseError?.message
    || (status >= 500
      ? 'The request could not be completed. Verify the backend Supabase configuration and check server logs.'
      : err.message)
  return response.status(status).json({
    error: { message },
  })
}
