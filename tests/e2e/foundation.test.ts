import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright'
import { routes } from '../../apps/web/src/constants/routes.js'
import { advanceFixture, auctionPath, origin } from '../fixture.js'

const warning =
  'Связь с аукционом прервалась. Цена и таймер могут быть неактуальны.'

const recovery = 'Связь восстановлена'

declare global {
  interface Window {
    auctionStreamTest: {
      send(data: unknown, index?: number): void
      fail(closed: boolean): void
      counts(): { total: number; active: number }
    }
  }
}

test('Next.js renders a seeded PostgreSQL snapshot and updates via SSE', async (context) => {
  const browser = await chromium.launch()
  context.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.goto(new URL(routes.home, origin).href)

  await page.getByRole('heading', { name: 'Тестовый лот' }).waitFor()
  assert.equal(await page.getByText(warning, { exact: true }).count(), 0)
  const livePanel = page.getByRole('region', { name: 'Тестовый лот' })
  assert.equal(
    await page
      .locator('body')
      .evaluate((body) => getComputedStyle(body).backgroundColor),
    'rgb(245, 242, 234)',
  )
  assert.deepEqual(
    await livePanel.evaluate((panel) => {
      const style = getComputedStyle(panel)

      return [style.backgroundColor, style.color]
    }),
    ['rgb(255, 250, 243)', 'rgb(37, 56, 49)'],
  )
  const version = Number(await page.locator('output').innerText())
  assert.ok(version >= 1)

  advanceFixture()
  await page.waitForFunction(
    (expected) =>
      Number(document.querySelector('output')?.textContent) === expected,
    version + 1,
  )
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  )
  await page.setViewportSize({ width: 1280, height: 900 })
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    1280,
  )

  const streamUrl = new URL(auctionPath + '/stream', origin).href
  await Promise.all([
    page.waitForEvent('requestfailed', {
      predicate: (request) => request.url() === streamUrl,
      timeout: 5_000,
    }),
    page.goto('about:blank'),
  ])
})

test('auction warns once about stale data and recovers in the background', async (context) => {
  const browser = await chromium.launch()
  context.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.clock.install()
  await page.addInitScript({ path: 'tests/e2e/fixtures/event-source.js' })

  await page.goto(new URL(routes.home, origin).href)
  await page.waitForFunction(
    () => window.auctionStreamTest.counts().active === 1,
  )
  const snapshotResponse = await page.request.get(
    new URL(auctionPath + '/snapshot', origin).href,
  )

  assert.ok(snapshotResponse.ok())
  const initial = await snapshotResponse.json()
  const auctionVersion = initial.auctionVersion + 1
  const first = {
    ...initial,
    auctionVersion,
    activeLot: {
      ...initial.activeLot,
      currentPriceMinor: Number.MAX_SAFE_INTEGER,
    },
  }

  const send = (data: unknown) =>
    page.evaluate((frame) => window.auctionStreamTest.send(frame), data)

  const counts = () => page.evaluate(() => window.auctionStreamTest.counts())
  const fail = (closed: boolean) =>
    page.evaluate((value) => window.auctionStreamTest.fail(value), closed)

  const notices = page.locator('[data-sonner-toast]')
  const warningAlert = page
    .getByRole('region', { name: 'Тестовый лот' })
    .getByRole('status')
    .filter({ hasText: warning })

  const recoveryToast = notices.filter({
    has: page.getByText(recovery, { exact: true }),
  })

  const displayedVersion = page.locator('output')

  await send(first)
  await page.waitForFunction(
    (version) =>
      Number(document.querySelector('output')?.textContent) === version,
    auctionVersion,
  )
  assert.equal(await warningAlert.count(), 0)
  assert.equal(await recoveryToast.count(), 0)
  const price = await page
    .getByText('Текущая цена:', { exact: false })
    .innerText()

  assert.equal(
    price.replaceAll('\u00a0', ' '),
    'Текущая цена: 90 071 992 547 409,91 ₽',
  )

  await fail(false)
  await warningAlert.waitFor()
  assert.equal(
    await page.getByRole('region', { name: /Уведомления/ }).count(),
    1,
  )
  assert.equal(await notices.count(), 0)
  const warningColor = () =>
    warningAlert.evaluate((alert) => getComputedStyle(alert).backgroundColor)

  assert.equal(await warningColor(), 'rgb(255, 240, 191)')
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark'
  })
  assert.equal(await warningColor(), 'rgb(85, 72, 36)')
  assert.equal(
    await page
      .getByRole('region', { name: 'Тестовый лот' })
      .evaluate((panel) => getComputedStyle(panel).backgroundColor),
    'rgb(34, 56, 45)',
  )
  assert.deepEqual(await counts(), { total: 1, active: 1 })

  await send({ ...first, auctionVersion: auctionVersion - 1 })
  await send({
    ...first,
    auctionVersion: auctionVersion + 1,
    serverNow: 'invalid',
  })
  await send({
    ...first,
    auctionVersion: auctionVersion + 1,
    activeLot: { ...first.activeLot, currentPriceMinor: -1 },
  })
  await send({
    ...first,
    auctionVersion: auctionVersion + 1,
    activeLot: { currentPriceMinor: 2500 },
  })
  await send(first)
  assert.equal(await warningAlert.count(), 1)
  assert.equal(await recoveryToast.count(), 0)
  assert.equal(Number(await displayedVersion.innerText()), auctionVersion)

  const later = {
    ...first,
    serverNow: new Date(Date.parse(first.serverNow) + 1_000).toISOString(),
    activeLot: { ...first.activeLot, currentPriceMinor: 1 },
  }

  await send(later)
  await recoveryToast.waitFor()
  assert.equal(
    await recoveryToast.evaluate(
      (toast) => getComputedStyle(toast).backgroundColor,
    ),
    'rgb(51, 77, 54)',
  )
  assert.equal(await warningAlert.count(), 0)
  assert.equal(
    await page.getByText('Текущая цена:', { exact: false }).innerText(),
    price,
  )
  await page.clock.runFor(4_000)
  await recoveryToast.waitFor({ state: 'hidden' })

  await page.clock.runFor(16_000)
  await send(later)
  await page.clock.runFor(5_100)
  await warningAlert.waitFor()
  assert.deepEqual(await counts(), { total: 2, active: 1 })

  const newest = {
    ...first,
    auctionVersion: auctionVersion + 1,
    activeLot: { ...first.activeLot, currentPriceMinor: null },
  }

  await page.evaluate(
    (frame) => window.auctionStreamTest.send(frame, 0),
    newest,
  )
  assert.equal(await warningAlert.count(), 1)
  await send(newest)
  await recoveryToast.waitFor()
  assert.equal(Number(await displayedVersion.innerText()), auctionVersion + 1)
  await page.getByText('Текущая цена: —', { exact: true }).waitFor()

  await fail(true)
  await warningAlert.waitFor()
  await recoveryToast.waitFor({ state: 'hidden' })
  assert.deepEqual(await counts(), { total: 2, active: 0 })
  await page.clock.runFor(1_000)
  assert.deepEqual(await counts(), { total: 2, active: 0 })
  await page.clock.runFor(1_100)
  assert.deepEqual(await counts(), { total: 3, active: 1 })

  await fail(true)
  await page.clock.runFor(3_000)
  assert.deepEqual(await counts(), { total: 3, active: 0 })
  await page.clock.runFor(1_100)
  assert.deepEqual(await counts(), { total: 4, active: 1 })

  await send({
    ...newest,
    auctionVersion: auctionVersion + 2,
    activeLot: { ...newest.activeLot, currentPriceMinor: 0 },
  })
  await recoveryToast.waitFor()
  await page.getByText('Текущая цена: 0 ₽', { exact: true }).waitFor()
  await fail(true)
  await page.clock.runFor(2_100)
  assert.deepEqual(await counts(), { total: 5, active: 1 })
})
