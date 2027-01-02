import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import {
  deliveryChanged,
  listingSchema,
  listingValues,
} from '../../apps/web/src/components/seller/ListingForm/ListingForm.schema.js'
import { profileSchema } from '../../apps/web/src/components/seller/SellerProfile/SellerProfile.schema.js'
import { shipmentSchema } from '../../apps/web/src/components/seller/ShipmentForm/ShipmentForm.schema.js'
import { buildApp } from '../../services/auctions/src/app.js'
import { validateListingAmounts } from '../../services/auctions/src/utils/input.js'
import { listingInput } from '../listing-fixture.js'

test('seller forms and Fastify agree on profile, listing and delivery boundaries', async (context) => {
  const origin = 'https://auction.example.test'
  const app = buildApp({
    databaseUrl: 'postgres://test@127.0.0.1:5432/auctions',
    emailChallenge: { origin, secret: 'local-form-validation-test-secret' },
  })

  context.after(() => app.close())

  // В отсутствие сессии валидный запрос дойдёт до проверки доступа (401).
  // Ошибка схемы вернёт 400 до обращения к базе.
  const check = async (
    url: string,
    method: 'PUT' | 'POST',
    payload: object,
    isValid: boolean,
  ) => {
    const response = await app.inject({
      method,
      url,
      headers: { origin, 'idempotency-key': randomUUID() },
      payload,
    })

    assert.equal(response.statusCode, isValid ? 401 : 400, response.body)
  }

  const profile = {
    displayName: 'Я'.repeat(100),
    phone: '1'.repeat(40),
    shippingCityId: randomUUID(),
    acceptsDispatchTerms: true,
  }

  for (const [payload, isValid] of [
    [profile, true],
    [{ ...profile, displayName: profile.displayName + 'я' }, false],
    [{ ...profile, phone: profile.phone + '1' }, false],
    [{ ...profile, shippingCityId: 'city' }, false],
    [{ ...profile, acceptsDispatchTerms: false }, false],
  ] as const) {
    assert.equal(profileSchema.safeParse(payload).success, isValid)
    await check('/api/v1/me/seller-profile', 'PUT', payload, isValid)
  }

  const route = {
    destinationCityId: randomUUID(),
    priceMinor: 0,
    estimatedDays: 120,
  }

  const listing = {
    ...listingInput(randomUUID(), randomUUID()),
    title: '📻'.repeat(140),
    description: 'я'.repeat(4000),
    condition: 'я'.repeat(1500),
    provenance: 'я'.repeat(1000),
    contents: 'я'.repeat(1500),
    photoIds: Array.from({ length: 12 }, () => randomUUID()),
    destinations: [route],
    startPriceMinor: 1,
    bidStepMinor: 1,
  }

  const destinations = Array.from({ length: 100 }, () => ({
    ...route,
    destinationCityId: randomUUID(),
  }))

  for (const [payload, isValid] of [
    [listing, true],
    [{ ...listing, description: listing.description + 'а' }, false],
    [{ ...listing, condition: listing.condition + 'а' }, false],
    [{ ...listing, provenance: listing.provenance + 'а' }, false],
    [{ ...listing, contents: listing.contents + 'а' }, false],
    [{ ...listing, destinations }, true],
    [{ ...listing, destinations: [...destinations, route] }, false],
    [{ ...listing, title: listing.title + 'а' }, false],
    [{ ...listing, startPriceMinor: 0 }, false],
    [{ ...listing, bidStepMinor: 0 }, false],
    [{ ...listing, photoIds: [] }, false],
    [{ ...listing, photoIds: [...listing.photoIds, randomUUID()] }, false],
    [{ ...listing, destinations: [] }, false],
    [{ ...listing, destinations: [{ ...route, estimatedDays: 121 }] }, false],
    [{ ...listing, destinations: [{ ...route, estimatedDays: 0 }] }, false],
  ] satisfies [typeof listing, boolean][]) {
    const parsed = listingSchema.safeParse(listingValues(payload))
    assert.equal(parsed.success, isValid)

    if (parsed.success) {
      assert.deepEqual(parsed.data, payload)
    }

    await check('/api/v1/me/listings', 'POST', payload, isValid)
  }
})

test('listing values preserve kopecks, reject unsafe totals and compare delivery independently of order', () => {
  const input = listingInput(randomUUID(), randomUUID())
  const route = input.destinations[0]!
  const values = listingValues(input)
  const parsed = listingSchema.parse({
    ...values,
    startPriceMinor: '10,01',
    bidStepMinor: '0.29',
  })

  assert.equal(parsed.startPriceMinor, 1001)
  assert.equal(parsed.bidStepMinor, 29)

  for (const price of ['1,001', '2e4', '-1', '1.']) {
    assert.ok(
      !listingSchema.safeParse({ ...values, startPriceMinor: price }).success,
    )
  }

  const max = {
    ...input,
    startPriceMinor: Number.MAX_SAFE_INTEGER - route.priceMinor,
  }

  assert.deepEqual(listingSchema.parse(listingValues(max)), max)
  assert.doesNotThrow(() => validateListingAmounts(max))

  for (const over of [
    { ...max, startPriceMinor: max.startPriceMinor + 1 },
    { ...max, bidStepMinor: route.priceMinor + 1 },
  ]) {
    assert.ok(!listingSchema.safeParse(listingValues(over)).success)
    assert.throws(() => validateListingAmounts(over))
  }

  const second = { ...route, destinationCityId: randomUUID() }
  const before = { ...input, destinations: [route, second] }
  assert.equal(
    deliveryChanged(before, { ...input, destinations: [second, route] }),
    false,
  )
  assert.ok(deliveryChanged(before, input))
  assert.ok(deliveryChanged(input, { ...input, shippingCityId: randomUUID() }))
  assert.ok(
    deliveryChanged(input, {
      ...input,
      destinations: [{ ...route, priceMinor: 0 }],
    }),
  )
  assert.ok(
    !listingSchema.safeParse({
      ...values,
      destinations: [...values.destinations, ...values.destinations],
    }).success,
  )
})

test('shipment requires a non-blank tracking number of up to 100 characters', () => {
  assert.deepEqual(shipmentSchema.parse({ trackingNumber: ' ABC-01 ' }), {
    trackingNumber: 'ABC-01',
  })
  assert.ok(
    shipmentSchema.safeParse({ trackingNumber: '1'.repeat(100) }).success,
  )

  for (const trackingNumber of ['  ', '1'.repeat(101), 'ABC\0']) {
    assert.ok(!shipmentSchema.safeParse({ trackingNumber }).success)
  }
})
