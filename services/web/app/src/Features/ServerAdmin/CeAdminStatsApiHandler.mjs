import { db } from '../../infrastructure/mongodb.mjs'
import { CeOrganization } from '../../models/CeOrganization.mjs'
import { CeGroup } from '../../models/CeGroup.mjs'

async function getStats() {
  const [users, admins, suspended, projects, active, inactive, organizations, groups] =
    await Promise.all([
      db.users.countDocuments({}),
      db.users.countDocuments({ isAdmin: true }),
      db.users.countDocuments({ suspended: true }),
      db.projects.countDocuments({}),
      db.projects.countDocuments({ active: { $ne: false } }),
      db.projects.countDocuments({ active: false }),
      CeOrganization.countDocuments({}),
      CeGroup.countDocuments({}),
    ])
  return {
    generatedAt: new Date().toISOString(),
    users: { total: users, admins, suspended },
    projects: { total: projects, active, inactive },
    organizations: { total: organizations },
    groups: { total: groups },
  }
}

export default { promises: { getStats } }