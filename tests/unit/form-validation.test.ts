import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { emailSchema } from '../../apps/web/src/schemas/email.schema.js'
import { codeSchema } from '../../apps/web/src/components/participation/CodeForm/CodeForm.schema.js'
import { buildApp } from '../../services/auctions/src/app.js'

const challengePath = '/api/v1/auth/email-challenges'

test('email and code forms agree with Fastify on valid, invalid and boundary inputs', async (context) => {
  const app = buildApp({
    databaseUrl: 'postgres://test@127.0.0.1:5432/auctions',
    emailChallenge: {
      origin: 'https://auction.example.test',
      secret: 'local-form-validation-test-secret',
    },
  })

  context.after(() => app.close())

  // Без гостевой cookie валидное тело доходит до контроллера (403).
  // Ошибка схемы даёт 400 раньше. Ни почта, ни БД здесь не нужны.
  const longest =
    'a'.repeat(64) +
    '@' +
    ('b'.repeat(62) + '.').repeat(2) +
    'c'.repeat(60) +
    '.ru'

  assert.equal(longest.length, 254)

  for (const [email, isValid] of [
    ['buyer@example.test', true],
    ['Anna+lots@example.test', true],
    ['anna&ivan@example.test', true],
    ['user@example.xn--p1ai', true],
    [longest, true],
    [longest + 'a', false],
    ['', false],
    ['broken', false],
    ['a..b@example.test', false],
    ['user@-example.test', false],
    ['user@example', false],
    ['user@пример.рф', false],
    ['a b@example.test', false],
    [null, false],
  ] as const) {
    const result = emailSchema.safeParse({ email })
    assert.equal(result.success, isValid, String(email))
    const response = await app.inject({
      method: 'POST',
      url: challengePath,
      headers: { 'idempotency-key': randomUUID() },
      payload: { email },
    })

    assert.equal(response.statusCode, isValid ? 403 : 400, String(email))
  }

  assert.deepEqual(emailSchema.parse({ email: '  buyer@example.test  ' }), {
    email: 'buyer@example.test',
  })

  for (const [code, isValid] of [
    ['012345', true],
    ['12345', false],
    ['1234567', false],
    ['12a456', false],
    ['12 345', false],
    [123456, false],
  ] as const) {
    const result = codeSchema.safeParse({ code })
    assert.equal(result.success, isValid, String(code))
    const response = await app.inject({
      method: 'PUT',
      url: challengePath + '/' + randomUUID() + '/session',
      payload: { code },
    })

    assert.equal(response.statusCode, isValid ? 403 : 400, String(code))
  }
})
