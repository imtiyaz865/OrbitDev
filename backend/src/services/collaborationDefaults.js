import { collaborations } from '../../../frontend/src/data/collaborations.js'

export const defaultCollaborations = collaborations

export function collaborationKey(eventName, communityName) {
  return `${String(eventName).trim().toLowerCase()}::${String(communityName).trim().toLowerCase()}`
}

function toIsoDate(value) {
  const raw = String(value || '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null
}

export function buildDefaultCollaborationRows(existingRows = []) {
  const existingByKey = new Map()
  for (const row of existingRows || []) {
    if (row?.event_name && row?.community_name) {
      existingByKey.set(collaborationKey(row.event_name, row.community_name), row)
    }
  }

  const rows = []
  const updates = []
  const seen = new Set()
  let alreadyExisted = 0

  defaultCollaborations.forEach((item, index) => {
    // Hardcoded data uses `partners` (an array), not `partner`/`community_name`.
    const partners = Array.isArray(item.partners)
      ? item.partners
      : item.partner
        ? [item.partner]
        : []
    const communityName = String(item.community_name || partners.join(', ')).trim()
    const eventName = String(item.event_name || item.title || '').trim()
    if (!communityName || !eventName) return

    const key = collaborationKey(eventName, communityName)
    if (seen.has(key)) return
    seen.add(key)

    const startDate = toIsoDate(item.startDate)
    const endDate = toIsoDate(item.endDate) && toIsoDate(item.endDate) !== startDate
      ? toIsoDate(item.endDate)
      : null
    const rawDate = String(item.date || '').trim()
    // Standard ISO dates are formatted from the columns; date_label is only for custom text.
    const label = String(item.date_label || '').trim() || (startDate ? null : rawDate || null)

    const row = {
      community_name: communityName,
      event_name: eventName,
      event_date: startDate,
      event_end_date: endDate,
      date_label: label,
      post_url: item.postUrl || item.announcementUrl || null,
      image_url: item.image || item.banner || null,
      sort_order: index,
      is_published: true,
    }

    const existingRow = existingByKey.get(key)
    if (existingRow) {
      alreadyExisted += 1
      const patch = {}
      if (existingRow.event_end_date !== endDate) patch.event_end_date = endDate
      // Clear legacy generated labels (e.g. "9–10 Oct 2026") so the shared formatter takes over.
      if (startDate && existingRow.date_label && existingRow.date_label !== label) patch.date_label = label
      if (Object.keys(patch).length) updates.push({ id: existingRow.id, ...patch })
      return
    }

    rows.push(row)
  })

  return { sourceCount: defaultCollaborations.length, alreadyExisted, rows, updates }
}

export async function seedDefaultCollaborations(supabase) {
  const { data: existing, error: fetchError } = await supabase
    .from('collaborations')
    .select('id,community_name,event_name,event_date,event_end_date,date_label')
  if (fetchError) throw fetchError

  const { sourceCount, alreadyExisted, rows, updates } = buildDefaultCollaborationRows(existing || [])
  if (rows.length) {
    const { error: insertError } = await supabase.from('collaborations').insert(rows)
    if (insertError) throw insertError
  }
  for (const { id, ...patch } of updates) {
    const { error: updateError } = await supabase
      .from('collaborations')
      .update(patch)
      .eq('id', id)
    if (updateError) throw updateError
  }

  return { sourceCount, alreadyExisted, inserted: rows.length, updated: updates.length }
}
