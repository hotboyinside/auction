import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useRef } from 'react'
import { expect } from 'storybook/test'
import styles from './Surfaces.module.scss'

function Surfaces({ title }: { title: string }) {
  const dialog = useRef<HTMLDialogElement>(null)

  return (
    <main className={styles.sample}>
      <header className={styles.header}>
        <strong>Секция</strong>
        <span>Цвет и типографика · Onest</span>
      </header>
      <p className={styles.caption}>Лот № 08 · Наручные часы</p>
      <h1>{title}</h1>
      <p>Стальной корпус, механический калибр с ручным заводом.</p>
      <dl className={styles.metrics}>
        <div>
          <dt>Текущая цена</dt>
          <dd>12 500 ₽</dd>
        </div>
        <div>
          <dt>До закрытия</dt>
          <dd className={styles.timer}>00:42</dd>
        </div>
      </dl>
      <ul className={styles.colors} aria-label="Цвета состояний">
        <li className={styles.success}>Подтверждение</li>
        <li className={styles.warning}>Ожидание</li>
        <li className={styles.danger}>Ошибка</li>
      </ul>
      <button type="button" onClick={() => dialog.current?.showModal()}>
        Проверить диалог
      </button>
      <dialog ref={dialog} aria-labelledby="sample-title">
        <h2 id="sample-title">Поверхность диалога</h2>
        <p>Текст, фон и фокус следуют выбранной теме.</p>
        <form method="dialog">
          <button type="submit">Закрыть</button>
        </form>
      </dialog>
    </main>
  )
}

const meta = {
  title: 'Foundations/Surfaces',
  component: Surfaces,
  args: { title: 'Ракета «Коперник»' },
} satisfies Meta<typeof Surfaces>

export default meta
type Story = StoryObj<typeof meta>
type PlayContext = Parameters<NonNullable<Story['play']>>[0]

// Сравниваем с примитивами палитры, чтобы заметить потерю привязки токенов темы.
const palette = {
  light: { page: 'paper-200', text: 'sage-850', dialog: 'paper-50' },
  dark: { page: 'green-950', text: 'sage-50', dialog: 'green-800' },
}

async function openAndCheckDialog({ canvas, globals, userEvent }: PlayContext) {
  const theme: unknown = globals.theme

  if (theme !== 'light' && theme !== 'dark') {
    throw new Error('Не выбрана тема Storybook')
  }

  const colors = palette[theme]
  const root = getComputedStyle(document.documentElement)

  function primitive(name: string) {
    const color = root.getPropertyValue('--palette-' + name).trim()

    if (!color) {
      throw new Error('Не найден цвет палитры ' + name)
    }

    return color
  }

  await expect(document.body).toHaveStyle({
    backgroundColor: primitive(colors.page),
    color: primitive(colors.text),
  })

  const heading = canvas.getByRole('heading', { level: 1 })
  await expect(getComputedStyle(heading).fontFamily).toMatch(/^Onest\b/)

  for (const sample of ['Секция №', '0123456789', '₽']) {
    const faces = await document.fonts.load('700 16px Onest', sample)
    await expect(faces.length).toBeGreaterThan(0)
  }

  const trigger = canvas.getByRole('button', { name: 'Проверить диалог' })
  await userEvent.click(trigger)
  const dialog = canvas.getByRole('dialog', { name: 'Поверхность диалога' })
  const close = canvas.getByRole('button', { name: 'Закрыть' })
  await expect(dialog).toBeVisible()
  await expect(getComputedStyle(dialog).colorScheme).toBe(theme)
  await expect(dialog).toHaveStyle({
    backgroundColor: primitive(colors.dialog),
    color: primitive(colors.text),
  })
  await expect(close).toHaveFocus()

  return { trigger, dialog }
}

export const Preview: Story = {
  play: async (context) => {
    const { trigger, dialog } = await openAndCheckDialog(context)
    await context.userEvent.keyboard('{Enter}')
    await expect(dialog).not.toBeVisible()
    await expect(trigger).toHaveFocus()
  },
}

export const OpenDialog: Story = {
  play: async (context) => {
    // Проверка доступности запускается после завершения play.
    await openAndCheckDialog(context)
  },
}
