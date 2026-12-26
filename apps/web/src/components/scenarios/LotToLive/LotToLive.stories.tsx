import type { components } from '@auction/api-client'
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useEffect, useState } from 'react'
import { expect, fn, waitFor, within } from 'storybook/test'
import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { Dialog } from '../../ui/Dialog'
import { Money } from '../../ui/Money'
import { toast } from '../../ui/Toast'
import styles from './LotToLive.module.scss'

const lot = {
  position: 8,
  title: 'Портативная консоль',
  contents: 'Консоль и картридж',
  bidStepMinor: 20_000,
  currentPriceMinor: 420_000,
  nextBidMinor: 440_000,
} satisfies Pick<
  components['schemas']['Lot'],
  'position' | 'title' | 'contents' | 'bidStepMinor'
> &
  Pick<
    components['schemas']['LotLiveState'],
    'currentPriceMinor' | 'nextBidMinor'
  >

const demoToastId = 'lot-to-live-demo'
const deliveryMinor = 35_000
const totalMinor = lot.nextBidMinor + deliveryMinor
const lotNumber = 'Лот № ' + String(lot.position).padStart(2, '0')

type ScenarioProps = {
  isConnected: boolean
  remainingSeconds: number
  onConfirm: (amountMinor: number) => void
}

function Photo() {
  return (
    <div
      className={styles.photo}
      role="img"
      aria-label="Консоль в прозрачном корпусе и картридж"
    />
  )
}

function CatalogPreview({ status }: { status: string }) {
  return (
    <a className={styles.card} href="#live-lot">
      <div className={styles.cover}>
        <Photo />
        <span className={styles.number}>{lotNumber}</span>
      </div>
      <div className={styles.caption}>
        <h2>{lot.title}</h2>
        <div className={styles.row}>
          <div>
            <span className={styles.label}>Текущая ставка</span>
            <Money amountMinor={lot.currentPriceMinor} />
          </div>
          <Badge>{status}</Badge>
        </div>
      </div>
    </a>
  )
}

function BidSummary() {
  return (
    <dl className={styles.summary}>
      <div className={styles.row}>
        <dt>Ваша ставка</dt>
        <dd>
          <Money amountMinor={lot.nextBidMinor} />
        </dd>
      </div>
      <div className={styles.row}>
        <dt>
          Доставка в ПВЗ<span className={styles.label}>Москва · Лесная, 5</span>
        </dt>
        <dd>
          <Money amountMinor={deliveryMinor} />
        </dd>
      </div>
      <div className={styles.row}>
        <dt>К оплате при победе</dt>
        <dd>
          <Money amountMinor={totalMinor} />
        </dd>
      </div>
    </dl>
  )
}

function BidAction({ onConfirm }: Pick<ScenarioProps, 'onConfirm'>) {
  const [isConfirming, setIsConfirming] = useState(false)

  function confirm() {
    setIsConfirming(false)
    onConfirm(lot.nextBidMinor)
    toast.info('Демонстрация завершена. Ставка не отправлена.', {
      id: demoToastId,
    })
  }

  return (
    <>
      <div className={styles.action}>
        <Button className={styles.bid} onClick={() => setIsConfirming(true)}>
          Поставить <Money amountMinor={lot.nextBidMinor} />
        </Button>
        <p>
          При победе с доставкой <Money amountMinor={totalMinor} />
        </p>
      </div>
      <Dialog
        title="Подтвердите ставку"
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
      >
        <div>
          {lotNumber} · {lot.title}
        </div>
        <BidSummary />
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => setIsConfirming(false)}>
            Отмена
          </Button>
          <Button onClick={confirm}>
            Подтвердить <Money amountMinor={lot.nextBidMinor} />
          </Button>
        </div>
      </Dialog>
    </>
  )
}

function LotToLive({
  isConnected,
  remainingSeconds,
  onConfirm,
}: ScenarioProps) {
  useEffect(() => () => toast.dismiss(demoToastId), [])

  const hasEnded = remainingSeconds <= 0
  const canBid = isConnected && !hasEnded
  const time =
    String(Math.floor(remainingSeconds / 60)).padStart(2, '0') +
    ':' +
    String(remainingSeconds % 60).padStart(2, '0')

  let status = 'Идут торги'

  if (!isConnected) {
    status = 'Нет связи'
  } else if (hasEnded) {
    status = 'Ждём итог'
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.heading}>Витрина и торги</h1>
      <div className={styles.pair}>
        <CatalogPreview status={status} />
        <section
          className={styles.live}
          id="live-lot"
          aria-labelledby="live-title"
          tabIndex={-1}
        >
          <div className={styles.identity}>
            <Photo />
            <div>
              <span className={styles.label}>{lotNumber}</span>
              <h2 id="live-title">{lot.title}</h2>
              <span className={styles.label}>{lot.contents}</span>
            </div>
          </div>
          <dl className={styles.metrics}>
            <div>
              <dt>Текущая ставка</dt>
              <dd>
                <Money amountMinor={lot.currentPriceMinor} />
              </dd>
            </div>
            <div>
              <dt>До окончания</dt>
              <dd>
                <span role="timer">{isConnected ? time : '—'}</span>
              </dd>
            </div>
          </dl>
          {canBid && (
            <div className={styles.row}>
              <span>Шаг ставки</span>
              <Money amountMinor={lot.bidStepMinor} />
            </div>
          )}
          {!isConnected && (
            <Alert tone="warning">
              Связь потеряна. Цена может быть устаревшей. Ставки недоступны до
              восстановления связи.
            </Alert>
          )}
          {isConnected && hasEnded && (
            <Alert>Время истекло. Подтверждаем итог торгов.</Alert>
          )}
          {canBid ? (
            <BidAction onConfirm={onConfirm} />
          ) : (
            <Button disabled>Ставка недоступна</Button>
          )}
        </section>
      </div>
    </main>
  )
}

const meta = {
  title: 'Scenarios/LotToLive',
  component: LotToLive,
  args: { remainingSeconds: 42, isConnected: true, onConfirm: fn() },
  argTypes: {
    remainingSeconds: {
      control: { type: 'number', min: 0, max: 300, step: 1 },
    },
  },
} satisfies Meta<typeof LotToLive>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Offline: Story = {
  args: { isConnected: false },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole('timer')).toHaveTextContent('—')
    const button = canvas.getByRole('button', { name: 'Ставка недоступна' })
    await expect(button).toBeDisabled()
    await userEvent.click(button)
    await expect(canvas.queryByRole('dialog')).toBeNull()
    await expect(args.onConfirm).not.toHaveBeenCalled()
  },
}

export const AwaitingResult: Story = {
  args: { remainingSeconds: 0 },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('timer')).toHaveTextContent('00:00')
    await waitFor(() =>
      expect(canvas.getByText(/Подтверждаем итог/)).toBeVisible(),
    )
    await expect(canvas.getByRole('button')).toBeDisabled()
    await expect(args.onConfirm).not.toHaveBeenCalled()
  },
}

export const Confirmation: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: /Поставить 4\s400\s₽/ }),
    )
    const dialog = within(await canvas.findByRole('dialog'))
    await waitFor(() => expect(dialog.getByText('4 750 ₽')).toBeVisible())
    await expect(dialog.getByText('Москва · Лесная, 5')).toBeVisible()
  },
}

export const ConfirmAndCancel: Story = {
  tags: ['!dev'],
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole('button', { name: /Поставить 4\s400\s₽/ })
    await userEvent.click(trigger)
    await expect(canvas.getByRole('button', { name: 'Отмена' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(trigger).toHaveFocus())
    await expect(args.onConfirm).not.toHaveBeenCalled()
    await userEvent.keyboard('{Enter}')
    const dialog = within(await canvas.findByRole('dialog'))
    await userEvent.click(
      dialog.getByRole('button', { name: /Подтвердить 4\s400\s₽/ }),
    )
    await expect(args.onConfirm).toHaveBeenCalledTimes(1)
    await expect(args.onConfirm).toHaveBeenCalledWith(lot.nextBidMinor)
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    await expect(trigger).toHaveFocus()
  },
}
