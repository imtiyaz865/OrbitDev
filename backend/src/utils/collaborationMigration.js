export const COLLABORATION_END_DATE_MIGRATION = 'Run database/migrations/009_collaboration_end_date.sql in Supabase'

export function collaborationEndDateMigrationMessage(error) {
  const details = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`
  return error?.code === '42703' || /event_end_date/i.test(details)
    ? COLLABORATION_END_DATE_MIGRATION
    : null
}
