import Errors from '../Errors/Errors.js'
import { CeSystemSettings } from '../../models/CeSystemSettings.mjs'

const DEFAULT_OPERATIONS = {
  login: true,
  projectCreation: true,
  invitations: true,
  compile: true,
}

function maintenanceIsActive(settings, now = new Date()) {
  if (!settings?.maintenance?.enabled) return false
  if (settings.maintenance.startsAt && settings.maintenance.startsAt > now) {
    return false
  }
  if (settings.maintenance.endsAt && settings.maintenance.endsAt <= now) {
    return false
  }
  return true
}

async function getSettings() {
  const settings = await CeSystemSettings.findOne({ key: 'singleton' }).lean()
  return {
    maintenance: settings?.maintenance || { enabled: false, message: '' },
    operations: { ...DEFAULT_OPERATIONS, ...(settings?.operations || {}) },
  }
}

async function assertOperationEnabled(operation, { isAdmin = false } = {}) {
  if (isAdmin) return
  const settings = await getSettings()
  const disabled =
    maintenanceIsActive(settings) || settings.operations[operation] === false
  if (disabled) {
    throw new Errors.ForbiddenError(
      settings.maintenance.message ||
        `${operation} is temporarily disabled by an administrator`
    )
  }
}

export default {
  promises: { assertOperationEnabled, getSettings },
}