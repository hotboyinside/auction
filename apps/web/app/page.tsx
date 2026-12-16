import type { AuctionSnapshot } from '@auction/api-client'
import { auctionsRequest } from '../src/api/auctionsRequest'
import { FoundationSnapshot } from '../src/components/FoundationSnapshot'
import { readWebConfig } from '../src/config/env'
import { apiRoutes } from '../src/constants/apiRoutes'

const fixtureAuctionId = '50000000-0000-4000-8000-000000000001'

async function readFixture() {
  try {
    return await auctionsRequest<AuctionSnapshot>(
      apiRoutes.auctions.snapshot(fixtureAuctionId),
      { cache: 'no-store' },
    )
  } catch {
    // В локальном окружении API может ещё запускаться.
    return undefined
  }
}

export const dynamic = 'force-dynamic'

export default async function Home() {
  const { fixtureEnabled } = readWebConfig()
  const snapshot = fixtureEnabled ? await readFixture() : undefined

  return (
    <main className="foundation">
      <section className="panel" aria-labelledby="title">
        <h1 id="title">Секция</h1>
        <p>Аукционы коллекционных вещей</p>
      </section>
      {fixtureEnabled ? (
        <FoundationSnapshot auctionId={fixtureAuctionId} initial={snapshot} />
      ) : null}
    </main>
  )
}
