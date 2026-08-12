import { parse } from 'csv/sync'
import Errors from '../Errors/Errors.js'
import EmailHelper from '../Helpers/EmailHelper.mjs'

const MAX_IMPORT_ROWS = 500

function normalizeImportRows(records) {
  if (!Array.isArray(records)) {
    throw new Errors.InvalidError('Invalid import preview data')
  }
  if (records.length === 0 || records.length > MAX_IMPORT_ROWS) {
    throw new Errors.InvalidError('CSV must contain between 1 and 500 rows')
  }
  const seenEmails = new Set()
  return records.map((record, index) => {
    const email = EmailHelper.parseEmail(record.email || '')
    const firstName = String(record.first_name ?? record.firstName ?? '')
      .trim()
      .slice(0, 255)
    const lastName = String(record.last_name ?? record.lastName ?? '')
      .trim()
      .slice(0, 255)
    let error
    if (!email) {
      error = 'Invalid email address'
    } else if (seenEmails.has(email)) {
      error = 'Duplicate email in CSV'
    } else {
      seenEmails.add(email)
    }
    return {
      rowNumber: record.rowNumber || index + 2,
      email,
      firstName,
      lastName,
      error,
    }
  })
}

function parseUserCsv(buffer) {
  let records
  try {
    records = parse(buffer, {
      bom: true,
      columns: true,
      skip_empty_lines: true,
      trim: true,
    })
  } catch (error) {
    throw new Errors.InvalidError(`Invalid CSV: ${error.message}`)
  }
  return normalizeImportRows(records)
}

export default { promises: { parseUserCsv, normalizeImportRows } }