import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { settingsSchema } from '../../apps/web/src/components/editor/AuctionSettings/AuctionSettings.schema.js'
import {
  reasonSchema,
  replySchema,
  scheduleSchema,
} from '../../apps/web/src/components/editor/utils/validation.js'
import { buildApp } from '../../services/auctions/src/app.js'

const settings = {
  title: '📻'.repeat(140),
  description: 'Я'.repeat(2000),
  startsAt: '2028-02-29T22:30',
  timeZone: 'Europe/Moscow',
  rules: {
    initialDurationSeconds: '1',
    extensionWindowSeconds: '20',
    maximumDurationSeconds: '3600',
  },
}

test('editor drafts and moderation agree with Fastify on field boundaries', async (context) => {
  const origin = 'https://auction.example.test'
  const app = buildApp({
    databaseUrl: 'postgres://test@127.0.0.1:5432/auctions',
    emailChallenge: { origin, secret: 'editor-form-validation-test-secret' },
  })

  context.after(() => app.close())

  // Валидное тело доходит до проверки сессии, неверное отклоняет JSON Schema.
  async function check(url: string, payload: object, isValid: boolean) {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/editor/' + url,
      headers: { origin, 'idempotency-key': randomUUID() },
      payload,
    })

    assert.equal(response.statusCode, isValid ? 401 : 400, response.body)
  }

  const { rules } = settings

  for (const [values, isValid] of [
    [settings, true],
    [{ ...settings, title: settings.title + 'а' }, false],
    [{ ...settings, description: settings.description + 'а' }, false],
    [{ ...settings, rules: { ...rules, initialDurationSeconds: '0' } }, false],
    [
      { ...settings, rules: { ...rules, extensionWindowSeconds: '1.5' } },
      false,
    ],
    [
      { ...settings, rules: { ...rules, maximumDurationSeconds: '3601' } },
      false,
    ],
  ] as const) {
    const parsed = settingsSchema.safeParse(values)
    assert.equal(parsed.success, isValid)
    const input = {
      ...values,
      startsAt: '2028-02-29T22:30:00.000Z',
      rules: {
        initialDurationSeconds: Number(values.rules.initialDurationSeconds),
        extensionWindowSeconds: Number(values.rules.extensionWindowSeconds),
        maximumDurationSeconds: Number(values.rules.maximumDurationSeconds),
      },
    }

    if (parsed.success) {
      assert.deepEqual(parsed.data, input)
    }

    await check('auctions', { ...input, listings: [] }, isValid)
  }

  for (const [reason, isValid] of [
    ['📷'.repeat(1000), true],
    ['Я'.repeat(1001), false],
    ['', false],
  ] as const) {
    assert.equal(reasonSchema.safeParse({ reason }).success, isValid)

    for (const target of ['listings', 'seller-profiles']) {
      await check(
        target + '/' + randomUUID() + '/decisions',
        { reason, decision: 'request_changes' },
        isValid,
      )
    }
  }
})

test('editor validates UTC dates, named time zones and lot duration', () => {
  const resumeAt = '2028-02-29T22:30'
  assert.equal(
    scheduleSchema.parse({ resumeAt }).resumeAt,
    '2028-02-29T22:30:00.000Z',
  )

  for (const invalid of [
    '',
    '0000-01-01T10:00',
    '2027-02-29T12:00',
    resumeAt + 'Z',
    resumeAt + '+03:00',
  ]) {
    assert.equal(scheduleSchema.safeParse({ resumeAt: invalid }).success, false)
    assert.equal(
      settingsSchema.safeParse({ ...settings, startsAt: invalid }).success,
      false,
    )
  }

  for (const timeZone of ['+03:00', 'Not/AZone', '']) {
    assert.equal(
      settingsSchema.safeParse({ ...settings, timeZone }).success,
      false,
    )
  }

  for (const initialDurationSeconds of ['1e2', '90.1', '91']) {
    const rules = {
      ...settings.rules,
      initialDurationSeconds,
      maximumDurationSeconds: '90',
    }

    assert.equal(
      settingsSchema.safeParse({ ...settings, rules }).success,
      false,
    )
  }
})

test('editor requires meaningful reasons and a valid support reply', () => {
  assert.equal(
    reasonSchema.parse({ reason: '  Проверить фото  ' }).reason,
    'Проверить фото',
  )
  const reply = { status: 'waiting', message: '📷'.repeat(3000) }
  assert.deepEqual(replySchema.parse(reply), reply)
  assert.equal(
    replySchema.safeParse({ ...reply, message: reply.message + 'a' }).success,
    false,
  )
  assert.equal(
    replySchema.safeParse({ ...reply, status: 'draft' }).success,
    false,
  )

  for (const value of ['   ', '\0', '\ud800']) {
    assert.equal(reasonSchema.safeParse({ reason: value }).success, false)
    assert.equal(
      replySchema.safeParse({ message: value, status: 'resolved' }).success,
      false,
    )
  }
})
