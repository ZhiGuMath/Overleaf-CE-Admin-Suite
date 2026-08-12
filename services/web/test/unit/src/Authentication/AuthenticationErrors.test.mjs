import { expect, vi } from 'vitest'

vi.mock('@overleaf/metrics', () => ({
  default: { inc: vi.fn() },
}))
vi.mock('@overleaf/settings', () => ({
  default: { siteUrl: 'http://example.com' },
}))

const {
  AccountLockedError,
  handleAuthenticateErrors,
} = await import(
  '../../../../app/src/Features/Authentication/AuthenticationErrors.mjs'
)

describe('AuthenticationErrors', function () {
  it('does not disclose that an account is locked', function () {
    const result = handleAuthenticateErrors(
      new AccountLockedError('account is locked'),
      { i18n: { translate: key => key } }
    )
    expect(result).toEqual({
      status: 401,
      type: 'error',
      key: 'invalid-password-retry-or-reset',
    })
  })
})
