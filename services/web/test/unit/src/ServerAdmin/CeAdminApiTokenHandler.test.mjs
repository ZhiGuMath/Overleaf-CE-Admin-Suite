import { expect } from 'chai'
import { describe, it } from 'vitest'
import Handler from '../../../../app/src/Features/ServerAdmin/CeAdminApiTokenHandler.mjs'

describe('CeAdminApiTokenHandler', function () {
  it('matches only the correct random secret digest', function () {
    const hash = Handler.hashSecret('correct-secret')
    expect(Handler.secretsMatch('correct-secret', hash)).to.equal(true)
    expect(Handler.secretsMatch('wrong-secret', hash)).to.equal(false)
    expect(Handler.secretsMatch('correct-secret', 'bad')).to.equal(false)
  })
})