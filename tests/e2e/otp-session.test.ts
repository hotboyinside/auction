import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chromium, type Page } from 'playwright'
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript'
import { readFixtureCode } from '../auth-fixture.js'

const tlsOrigin = process.env.AUCTION_TEST_TLS_ORIGIN
const webSources = new URL('../../apps/web/src/', import.meta.url)
const browserModules = [
  'api/request',
  'constants/apiRoutes',
  'constants/timing',
  'error-codes',
]

async function exposeRequestModule(page: Page) {
  const errorCodesPath = '/__test_modules/error-codes'
  await page.addScriptTag({
    type: 'importmap',
    content: JSON.stringify({
      imports: { '@auction/api-client/error-codes': errorCodesPath },
    }),
  })

  for (const module of browserModules) {
    const sourceUrl =
      module === 'error-codes'
        ? new URL(
            '../../packages/api-client/src/error-codes.ts',
            import.meta.url,
          )
        : new URL(module + '.ts', webSources)

    const source = readFileSync(sourceUrl, 'utf8')
    const { outputText } = transpileModule(source, {
      compilerOptions: {
        module: ModuleKind.ESNext,
        target: ScriptTarget.ES2022,
      },
    })

    await page.route('**/__test_modules/' + module, (route) =>
      route.fulfill({ contentType: 'text/javascript', body: outputText }),
    )
  }
}

test(
  'browser refreshes a missing access cookie and removes both cookies on logout',
  {
    skip: !tlsOrigin,
  },
  async (context) => {
    assert.ok(tlsOrigin)
    const browser = await chromium.launch()
    context.after(() => browser.close())
    const page = await browser.newPage({ ignoreHTTPSErrors: true })
    await page.goto(tlsOrigin)

    const challenge = await page.evaluate(async (email) => {
      const response = await fetch('/api/v1/auth/email-challenges', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': crypto.randomUUID(),
        },
        body: JSON.stringify({ email }),
      })

      return {
        status: response.status,
        id: (await response.json()).id as string,
      }
    }, randomUUID() + '@example.test')

    assert.equal(challenge.status, 202)
    const code = readFixtureCode(challenge.id)

    const result = await page.evaluate(
      async ({ id, code }) => {
        const confirmation = await fetch(
          '/api/v1/auth/email-challenges/' + id + '/session',
          {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code }),
          },
        )

        const session = await fetch('/api/v1/me/session')

        return {
          confirmation: confirmation.status,
          session: session.status,
          csrf: (await session.json()).csrfToken as string,
        }
      },
      { id: challenge.id, code },
    )

    assert.equal(result.confirmation, 200)
    assert.equal(result.session, 200)
    const cookieContext = page.context()
    const sessionUrl = new URL('/api/v1/me/session', tlsOrigin).href
    const cookies = await cookieContext.cookies(sessionUrl)
    const sessionCookie = cookies.find(
      ({ name }) => name === '__Host-auction-session',
    )

    const refreshCookie = cookies.find(
      ({ name }) => name === '__Secure-auction-refresh',
    )

    assert.equal(sessionCookie?.secure, true)
    assert.equal(sessionCookie?.httpOnly, true)
    assert.equal(sessionCookie?.sameSite, 'Lax')
    assert.equal(refreshCookie?.secure, true)
    assert.equal(refreshCookie?.httpOnly, true)
    assert.equal(refreshCookie?.sameSite, 'Lax')
    assert.equal(refreshCookie?.path, '/api/v1/me/session')
    assert.equal(
      (await cookieContext.cookies(tlsOrigin)).some(
        ({ name }) => name === '__Secure-auction-refresh',
      ),
      false,
    )

    await cookieContext.clearCookies({ name: '__Host-auction-session' })
    await exposeRequestModule(page)
    const recovery = await page.evaluate(async (modulePath) => {
      const before = await fetch('/api/v1/me/session')
      const { request } = await import(modulePath)
      const after = await request('/api/v1/me/session')

      return {
        before: before.status,
        csrf: after.csrfToken as string,
      }
    }, '/__test_modules/api/request')

    assert.deepEqual(recovery, {
      before: 401,
      csrf: result.csrf,
    })
    const rotated = (await cookieContext.cookies(sessionUrl)).find(
      ({ name }) => name === '__Secure-auction-refresh',
    )

    assert.ok(rotated && refreshCookie)
    assert.notEqual(rotated.value, refreshCookie.value)
    // Chromium adjusts Expires against the response Date, which has second precision.
    assert.ok(Math.abs(rotated.expires - refreshCookie.expires) <= 1)

    await cookieContext.clearCookies({ name: '__Host-auction-session' })
    assert.equal(
      await page.evaluate(
        async (token) =>
          (
            await fetch('/api/v1/me/session', {
              method: 'DELETE',
              headers: { 'x-csrf-token': token },
            })
          ).status,
        result.csrf,
      ),
      204,
    )
    assert.equal(
      (await cookieContext.cookies(sessionUrl)).some(
        ({ name }) =>
          name === '__Host-auction-session' ||
          name === '__Secure-auction-refresh',
      ),
      false,
    )
  },
)
