import { expect, it } from 'vitest'
import CeMemberCsvHandler from '../../../../app/src/Features/CeOrganizations/CeMemberCsvHandler.mjs'

it('normalizes BOM CSV rows and reports duplicate or invalid roles', async function () {
  const rows = await CeMemberCsvHandler.promises.parseMembers(
    Buffer.from(
      '\uFEFFemail,role\n User@Example.com ,member\nuser@example.com,member\nadmin@example.com,owner\n'
    )
  )

  expect(rows).toEqual([
    { row: 2, email: 'user@example.com', role: 'member', error: undefined },
    {
      row: 3,
      email: 'user@example.com',
      role: 'member',
      error: 'Duplicate email address',
    },
    {
      row: 4,
      email: 'admin@example.com',
      role: 'owner',
      error: 'Role must be groupAdmin or member',
    },
  ])
})