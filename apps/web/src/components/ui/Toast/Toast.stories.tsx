import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useEffect, useState } from 'react'
import { expect, waitFor, within } from 'storybook/test'
import { AuctionConnectionNotice } from '../../AuctionConnectionNotice'
import { Button } from '../Button'
import { Panel } from '../Panel'
import { sample } from '../utils/sample'
import { toast } from './toast'
import styles from './Toast.stories.module.scss'

const messages = {
  info: 'Ссылка на лот скопирована',
  success: 'Лот добавлен в избранное',
  warning: 'До начала торгов осталось пять минут',
  error: 'Не удалось сохранить изменения. Попробуйте ещё раз.',
  offline:
    'Связь с аукционом прервалась. Цена и таймер могут быть неактуальны.',
  online: 'Связь восстановлена',
}

function ToastDemo() {
  const [isStale, setIsStale] = useState(false)

  useEffect(() => () => toast.dismiss(), [])

  function showSeries() {
    toast.info(messages.info)
    toast.success(messages.success)
    toast.warning(messages.warning)
  }

  return (
    <div className={styles.demo}>
      <header className={styles.header}>
        <h1>Уведомления</h1>
        <button
          className={styles.clear}
          type="button"
          onClick={() => toast.dismiss()}
        >
          Очистить
        </button>
      </header>
      <p>
        Сообщения исчезают через 4 секунды. Наведите курсор или коснитесь
        стопки, чтобы раскрыть её.
      </p>
      <Panel>
        <h2>Сообщения</h2>
        <div className={styles.pair}>
          <Button variant="secondary" onClick={() => toast.info(messages.info)}>
            Информация
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast.success(messages.success)}
          >
            Успех
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast.warning(messages.warning)}
          >
            Внимание
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast.error(messages.error)}
          >
            Ошибка
          </Button>
        </div>
        <Button onClick={showSeries}>Показать три подряд</Button>
      </Panel>
      <Panel>
        <h2>Связь с аукционом</h2>
        <p>
          При обрыве связи предупреждение остаётся на экране до восстановления.
          После восстановления появится короткое уведомление.
        </p>
        <AuctionConnectionNotice auctionId="demo" isStale={isStale} />
        <div className={styles.pair}>
          <Button variant="secondary" onClick={() => setIsStale(true)}>
            Обрыв
          </Button>
          <Button
            variant="secondary"
            disabled={!isStale}
            onClick={() => setIsStale(false)}
          >
            Восстановить
          </Button>
        </div>
      </Panel>
    </div>
  )
}

const meta = {
  title: 'Components/Toast',
  component: ToastDemo,
  decorators: [sample],
  parameters: { controls: { disable: true } },
} satisfies Meta<typeof ToastDemo>

export default meta

type Story = StoryObj<typeof meta>

export const Interactive: Story = {}

function example(button: string, message: string): Story {
  return {
    play: async ({ canvas, canvasElement, userEvent }) => {
      const body = within(canvasElement.ownerDocument.body)
      const trigger = canvas.getByRole('button', { name: button })
      await userEvent.click(trigger)
      await waitFor(() => expect(body.getByText(message)).toBeVisible())
      await expect(trigger).toHaveFocus()
    },
  }
}

export const Default = example('Информация', messages.info)
export const Recovered: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Обрыв' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Восстановить' }))
    await within(canvasElement.ownerDocument.body).findByText(messages.online)
    await expect(canvas.queryByText(messages.offline)).toBeNull()
  },
}
export const Offline = example('Обрыв', messages.offline)
export const Error = example('Ошибка', messages.error)

const checkConnection: Story['play'] = async ({
  canvas,
  canvasElement,
  userEvent,
}) => {
  const body = within(canvasElement.ownerDocument.body)
  const disconnect = canvas.getByRole('button', { name: 'Обрыв' })
  await userEvent.click(disconnect)
  await body.findByText(messages.offline)
  await userEvent.click(disconnect)
  await expect(body.getAllByText(messages.offline)).toHaveLength(1)
  await expect(disconnect).toHaveFocus()
  await userEvent.click(
    canvas.getByRole('button', { name: 'Показать три подряд' }),
  )
  await body.findByText(messages.warning)
  await expect(canvas.getByRole('status')).toHaveTextContent(messages.offline)
  await userEvent.click(canvas.getByRole('button', { name: 'Очистить' }))
  await waitFor(() => expect(canvas.getByText(messages.offline)).toBeVisible())
  const recover = canvas.getByRole('button', { name: 'Восстановить' })
  await userEvent.click(recover)
  await body.findByText(messages.online)
  await expect(canvas.queryByText(messages.offline)).toBeNull()
  await userEvent.click(disconnect)
  await waitFor(() => expect(body.queryByText(messages.online)).toBeNull())
  await waitFor(() => expect(canvas.getByText(messages.offline)).toBeVisible())
  await userEvent.click(recover)
  await body.findByText(messages.online)
}

export const ConnectionTransitions: Story = {
  tags: ['!dev'],
  play: checkConnection,
}
