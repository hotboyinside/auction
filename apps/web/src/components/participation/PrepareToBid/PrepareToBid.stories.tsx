import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useEffect, useRef, useState } from 'react'
import { expect, fn, waitFor, within } from 'storybook/test'
import { LotPhoto } from '../../catalog/LotPhoto'
import { section } from '../../catalog/utils/examples'
import { consoleLot } from '../../catalog/utils/fixtures'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Panel } from '../../ui/Panel'
import { CitySearch } from '../CitySearch'
import { TimedCodeForm } from '../utils/TimedCodeForm'
import { EmailForm } from '../EmailForm'
import {
  ParticipationSummary,
  type ParticipationSummaryProps,
} from '../ParticipationSummary'
import { PickupSelector } from '../PickupSelector'
import {
  bidStepMinor,
  challenge,
  cities,
  details,
  email,
  now,
  nextBidMinor,
  options,
  otherOptions,
  quoteFor,
} from '../utils/fixtures'
import type {
  DeliveryQuoteInput,
  QuotedDelivery,
  ShippingCity,
} from '../utils/types'
import styles from './PrepareToBid.module.scss'

const demoCode = '031246'
const headings = {
  email: 'Войдите для участия',
  code: 'Проверьте почту',
  city: 'Куда доставить лот?',
  summary: 'Проверьте условия',
  ready: 'Всё готово к торгам',
}

type Step = keyof typeof headings

function PrepareToBid({
  onReady,
}: {
  onReady: ParticipationSummaryProps['onConfirmTerms']
}) {
  const title = useRef<HTMLHeadingElement>(null)
  const [step, setStep] = useState<Step>('email')
  const [address, setAddress] = useState('')
  const [isInvalid, setInvalid] = useState(false)
  const [query, setQuery] = useState('')
  const [city, setCity] = useState<ShippingCity>()
  const [quote, setQuote] = useState<QuotedDelivery>()
  const [isPickerOpen, setPickerOpen] = useState(false)
  const [previousPrice, setPreviousPrice] = useState<number>()
  const [codeValue, setCodeValue] = useState(demoCode)
  const available = [...options, ...otherOptions].filter(
    ({ point }) => point.cityId === city?.id,
  )

  const results = cities.filter(({ name }) =>
    name.toLowerCase().includes(query.trim().toLowerCase()),
  )

  useEffect(() => {
    if (step !== 'email') {
      title.current?.focus()
    }
  }, [step])

  function changeCity() {
    setPickerOpen(false)
    setCity(undefined)
    setQuery('')

    if (quote) {
      setPreviousPrice(quote.priceMinor)
    }

    setQuote(undefined)
    setStep('city')
  }

  function choose({ pickupPointId }: DeliveryQuoteInput) {
    const option = available.find(({ point }) => point.id === pickupPointId)

    if (!option) {
      return
    }

    if (quote) {
      setPreviousPrice(quote.priceMinor)
    }

    setQuote(quoteFor(option))
    setPickerOpen(false)
    setStep('summary')
  }

  return (
    <Panel className={styles.prepare}>
      <div className={styles.lot}>
        <LotPhoto
          className={styles.photo}
          src={consoleLot.thumbnailUrl}
          alt=""
        />
        <div>
          <small>Лот № {consoleLot.position}</small>
          <strong>{consoleLot.title}</strong>
        </div>
      </div>
      <h1 tabIndex={-1} ref={title}>
        {headings[step]}
      </h1>
      {step === 'email' && (
        <EmailForm
          nowMs={now}
          initialEmail={address}
          onRequestCode={(input) => {
            setAddress(input.email)
            setCodeValue(demoCode)
            setInvalid(false)
            setStep('code')
          }}
        />
      )}
      {step === 'code' && (
        <>
          <Alert>
            Демонстрационный код · <strong>{codeValue}</strong>
          </Alert>
          <TimedCodeForm
            email={address}
            nowMs={now}
            challenge={challenge}
            error={isInvalid ? 'invalid' : undefined}
            onVerify={(_, { code }) => {
              if (code !== codeValue) {
                setInvalid(true)

                return
              }

              changeCity()
            }}
            onEditEmail={() => setStep('email')}
            onResend={() => {
              setInvalid(false)
              setCodeValue(codeValue === demoCode ? '351624' : demoCode)
            }}
          />
        </>
      )}
      {step === 'city' && (
        <CitySearch
          cities={results}
          query={query}
          onQueryChange={setQuery}
          onRetry={() => setQuery('')}
          onSelect={(selected) => {
            setCity(selected)
            setPickerOpen(true)
          }}
        />
      )}
      {step === 'summary' && quote && (
        <ParticipationSummary
          quote={quote}
          bidMinor={nextBidMinor}
          bidStepMinor={bidStepMinor}
          nowMs={now}
          haveTermsChanged={
            previousPrice !== undefined && previousPrice !== quote.priceMinor
          }
          onChangePoint={() => setPickerOpen(true)}
          onRefreshQuote={() => setPickerOpen(true)}
          onConfirmTerms={(terms) => {
            setPreviousPrice(quote.priceMinor)
            onReady(terms)
            setStep('ready')
          }}
        />
      )}
      {isPickerOpen && city && (
        <PickupSelector
          city={city}
          options={available}
          details={details}
          initialPointId={quote?.pickupPoint.id}
          onConfirm={choose}
          onChangeCity={changeCity}
          onRetry={changeCity}
          onClose={() => setPickerOpen(false)}
        />
      )}
      {step === 'ready' && (
        <>
          <Alert tone="success">
            Условия подтверждены. Ставка ещё не сделана.
          </Alert>
          <Button variant="secondary" onClick={() => setStep('summary')}>
            Вернуться к условиям
          </Button>
        </>
      )}
    </Panel>
  )
}

const meta = {
  title: 'Scenarios/PrepareToBid',
  component: PrepareToBid,
  decorators: [section],
  args: { onReady: fn() },
} satisfies Meta<typeof PrepareToBid>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const ResendCode: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox'), email + '{Enter}')

    for (const code of ['351624', demoCode]) {
      const input = await canvas.findByRole('textbox', {
        name: 'Код из письма',
      })

      await userEvent.type(input, '123')
      await userEvent.click(
        canvas.getByRole('button', { name: 'Пропустить ожидание' }),
      )
      await userEvent.click(
        canvas.getByRole('button', { name: 'Отправить новый код' }),
      )
      await expect(canvas.getByRole('textbox')).toHaveValue('')
      await waitFor(() => expect(canvas.getByText(code)).toBeVisible())
      await expect(
        canvas.getByRole('button', { name: /Новый код через/ }),
      ).toBeDisabled()
    }

    await userEvent.type(canvas.getByRole('textbox'), demoCode + '{Enter}')
    await expect(
      await canvas.findByRole('button', { name: 'Иваново' }),
    ).toBeVisible()
  },
}
export const CorrectCode: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox'), email + '{Enter}')
    const code = await canvas.findByRole('textbox', { name: 'Код из письма' })

    for (const invalid of ['111111', '222222']) {
      await userEvent.type(code, invalid + '{Enter}')
      await expect(await canvas.findByText(/Код не подошёл/)).toBeVisible()
      await expect(code).toHaveAttribute('aria-invalid', 'true')
      await userEvent.clear(code)
      await expect(canvas.queryByText(/Код не подошёл/)).toBeNull()
    }

    await userEvent.type(code, demoCode)
    await waitFor(() =>
      expect(code).not.toHaveAttribute('aria-invalid', 'true'),
    )
    await expect(canvas.queryByText(/Код не подошёл/)).toBeNull()
    await userEvent.keyboard('{Enter}')
    await expect(
      await canvas.findByRole('button', { name: 'Иваново' }),
    ).toBeVisible()
  },
}

export const ChangeCity: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole('textbox'), email + '{Enter}')
    const code = await canvas.findByRole('textbox', { name: 'Код из письма' })
    await userEvent.type(code, demoCode + '{Enter}')

    async function click(name: RegExp) {
      await userEvent.click(await canvas.findByRole('button', { name }))
    }

    await click(/^Москва$/)
    await click(/^Пункт 1,/)
    await click(/Выбрать этот пункт/)
    await expect(
      canvas.getByRole('button', { name: /Подтвердить сумму.*4\s650/ }),
    ).toBeVisible()
    await click(/Изменить пункт выдачи/)
    await click(/Изменить город/)
    await click(/^Тверь$/)
    await waitFor(() =>
      expect(canvas.getByText('Нет доступных пунктов')).toBeVisible(),
    )
    await click(/Изменить город/)
    await click(/^Иваново$/)
    await click(/^Пункт 1,/)
    await click(/Выбрать этот пункт/)
    await waitFor(() =>
      expect(canvas.getByText('Условия изменились')).toBeVisible(),
    )
    await expect(
      canvas.getByRole('button', { name: /Подтвердить сумму.*4\s750/ }),
    ).toBeVisible()
    await expect(args.onReady).not.toHaveBeenCalled()
  },
}

export const Walkthrough: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole('textbox'), email + '{Enter}')
    const code = await canvas.findByRole('textbox', { name: 'Код из письма' })
    await userEvent.type(code, demoCode)
    await expect(args.onReady).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: 'Войти' }))
    const city = await canvas.findByRole('button', { name: 'Иваново' })
    await userEvent.click(city)
    await userEvent.click(canvas.getByRole('button', { name: 'Закрыть' }))
    await expect(city).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    const picker = await canvas.findByRole('dialog')

    // Синтетический Escape не вызывает нативное закрытие модального окна.
    if (!(picker instanceof HTMLDialogElement)) {
      throw new Error('Expected a native dialog')
    }

    picker.requestClose()
    await waitFor(() => expect(city).toHaveFocus())
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    await userEvent.click(city)

    async function selectPoint(address: RegExp) {
      const dialog = within(await canvas.findByRole('dialog'))
      const list = dialog.queryByRole('button', { name: 'Списком' })

      if (list) {
        await userEvent.click(list)
      }

      const rows = within(
        dialog.getByRole('group', { name: 'Список пунктов выдачи' }),
      )

      await userEvent.click(rows.getByRole('button', { name: address }))
      await userEvent.click(
        dialog.getByRole('button', { name: 'Выбрать этот пункт' }),
      )
    }

    await selectPoint(/Ленина/)
    await expect(args.onReady).not.toHaveBeenCalled()
    const changePoint = canvas.getByRole('button', {
      name: 'Изменить пункт выдачи',
    })

    await userEvent.click(changePoint)
    await selectPoint(/Почтовая/)
    await expect(changePoint).toHaveFocus()
    await expect(canvas.queryByText('Условия изменились')).toBeNull()
    await expect(canvas.getByText('Иваново, Почтовая улица, 9')).toBeVisible()
    await expect(args.onReady).not.toHaveBeenCalled()
    await userEvent.click(
      canvas.getByRole('button', { name: /Подтвердить сумму.*4\s750/ }),
    )
    await expect(args.onReady).toHaveBeenCalledTimes(1)
    await expect(args.onReady).toHaveBeenCalledWith({
      bidMinor: 440_000,
      deliveryQuoteId: quoteFor(options[1]).id,
    })
    await expect(canvas.getByRole('status')).toHaveTextContent(
      'Ставка ещё не сделана',
    )
  },
}
