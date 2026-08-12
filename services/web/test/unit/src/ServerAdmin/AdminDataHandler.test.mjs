import { expect } from 'vitest'
import Errors from '../../../../app/src/Features/Errors/Errors.js'
import AdminDataHandler from '../../../../app/src/Features/ServerAdmin/AdminDataHandler.mjs'

describe('AdminDataHandler', function () {
  it('parses quoted CSV values and a UTF-8 BOM', async function () {
    const rows = await AdminDataHandler.promises.parseUserCsv(
      Buffer.from(
        '\uFEFFemail,first_name,last_name\nuser@example.com,"First, Name",Last\n'
      )
    )

    expect(rows).to.deep.equal([
      {
        rowNumber: 2,
        email: 'user@example.com',
        firstName: 'First, Name',
        lastName: 'Last',
        error: undefined,
      },
    ])
  })

  it('marks duplicate and invalid email rows', async function () {
    const rows = await AdminDataHandler.promises.parseUserCsv(
      Buffer.from(
        'email,first_name,last_name\nuser@example.com,A,One\nuser@example.com,B,Two\ninvalid,C,Three\n'
      )
    )

    expect(rows[1].error).to.equal('Duplicate email in CSV')
    expect(rows[2].error).to.equal('Invalid email address')
  })

  it('preserves normalized preview data during confirmation', async function () {
    const rows = await AdminDataHandler.promises.normalizeImportRows([
      {
        rowNumber: 7,
        email: 'USER@example.com',
        firstName: ' First ',
        lastName: ' Last ',
      },
    ])

    expect(rows[0]).to.include({
      rowNumber: 7,
      email: 'user@example.com',
      firstName: 'First',
      lastName: 'Last',
    })
  })

  it('rejects imports larger than 500 rows', async function () {
    const records = Array.from({ length: 501 }, (_, index) => ({
      email: `user-${index}@example.com`,
    }))

    expect(() =>
      AdminDataHandler.promises.normalizeImportRows(records)
    ).to.throw(Errors.InvalidError)
  })
})