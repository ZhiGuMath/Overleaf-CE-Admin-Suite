import { parse } from 'csv/sync'
import Errors from '../Errors/Errors.js'

const MAX_ROWS = 500
const ROLES = new Set(['groupAdmin', 'member'])

async function parseMembers(buffer) {
  const records = parse(buffer, {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
  })
  if (records.length > MAX_ROWS) {
    throw new Errors.InvalidError(`CSV contains more than ${MAX_ROWS} rows`)
  }
  const seen = new Set()
  return records.map((record, index) => {
    const email = String(record.email || '').trim().toLowerCase()
    const role = String(record.role || 'member').trim()
    let error
    if (!email || !email.includes('@')) error = 'Invalid email address'
    else if (!ROLES.has(role)) error = 'Role must be groupAdmin or member'
    else if (seen.has(email)) error = 'Duplicate email address'
    seen.add(email)
    return { row: index + 2, email, role, error }
  })
}

export default { promises: { parseMembers } }