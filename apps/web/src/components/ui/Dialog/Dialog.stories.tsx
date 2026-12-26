import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { Dialog } from './Dialog'
import { useArgs } from 'storybook/preview-api'
import { StoryToggle } from '../utils/StoryToggle'
import { expect, fn, waitFor } from 'storybook/test'
import { Button } from '../Button'
import { Input } from '../Input'
import { Alert } from '../Alert'

const meta = {
  title: 'Components/Dialog',
  component: Dialog,
  decorators: [sample],
  args: {
    title: 'Напоминание о торгах',
    isOpen: false,
    onClose: fn(),
    children: (
      <>
        <Alert title="Лот № 08 · Ракета «Коперник»">
          Письмо придёт до начала аукциона.
        </Alert>
        <Input label="Почта" type="email" placeholder="reader@example.test" />
      </>
    ),
  },
} satisfies Meta<typeof Dialog>

export default meta

type Story = StoryObj<typeof meta>

function Example(args: React.ComponentProps<typeof Dialog>) {
  const [, updateArgs] = useArgs<typeof args>()

  return (
    <StoryToggle
      isEnabled={args.isOpen}
      onChange={(isOpen) => updateArgs({ isOpen })}
    >
      {(isOpen, setIsOpen) => (
        <>
          <Button onClick={() => setIsOpen(true)}>Настроить уведомления</Button>
          <Dialog
            {...args}
            isOpen={isOpen}
            onClose={() => {
              setIsOpen(false)
              args.onClose()
            }}
          >
            {args.children}
            <form method="dialog">
              <Button variant="secondary" type="submit">
                Закрыть
              </Button>
            </form>
          </Dialog>
        </>
      )}
    </StoryToggle>
  )
}

export const Default: Story = {
  render: Example,
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole('button')
    await userEvent.click(trigger)
    const input = await canvas.findByRole('textbox')
    await waitFor(() => expect(input).toHaveFocus())
    await userEvent.tab()
    await expect(canvas.getByRole('button', { name: 'Закрыть' })).toHaveFocus()
    await userEvent.tab({ shift: true })
    await waitFor(() => expect(input).toHaveFocus())
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(args.onClose).toHaveBeenCalledTimes(1))
    await expect(trigger).toHaveFocus()
    await userEvent.click(trigger)
    await waitFor(() => expect(input).toHaveFocus())
    await userEvent.click(canvas.getByRole('button', { name: 'Закрыть' }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalledTimes(2))
    await expect(trigger).toHaveFocus()
  },
}

export const Open: Story = { render: Example, args: { isOpen: true } }
