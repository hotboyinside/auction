import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn, waitFor } from 'storybook/test'
import { editorSample } from '../utils/sample'
import { Button } from '../../ui/Button'
import { EditorAction, type EditorActionProps } from './EditorAction'

const meta = {
  title: 'Editor/EditorAction',
  component: EditorAction,
  decorators: [editorSample],
  args: {
    label: 'Вернуть на уточнение',
    children: <strong>Карманный CD-плеер</strong>,
    onConfirm: fn(),
  },
} satisfies Meta<typeof EditorAction>

export default meta
type Story = StoryObj<typeof meta>

export const Keyboard: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole('button', { name: args.label })
    await userEvent.tab()
    await expect(trigger).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByRole('textbox')).toHaveFocus()
    await userEvent.keyboard('Измените город')
    await userEvent.tab()
    await userEvent.tab()
    await expect(canvas.getByRole('button', { name: 'Назад' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(canvas.queryByRole('dialog')).toBeNull())
    await expect(trigger).toHaveFocus()
    await expect(args.onConfirm).not.toHaveBeenCalled()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByRole('textbox')).toHaveValue('')
    await userEvent.click(canvas.getByRole('button', { name: 'Подтвердить' }))
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Заполните поле',
    )
    await expect(args.onConfirm).not.toHaveBeenCalled()
  },
}

export const Pending: Story = {
  args: { isPending: true },
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole('button', { name: args.label })
    await expect(trigger).toBeDisabled()
    await userEvent.click(trigger)
    await expect(canvas.queryByRole('dialog')).toBeNull()
    await expect(args.onConfirm).not.toHaveBeenCalled()
  },
}

function PermissionChange(props: EditorActionProps) {
  const [isDisabled, setDisabled] = useState(false)

  return (
    <div onChangeCapture={() => setDisabled(true)}>
      <EditorAction {...props} isDisabled={isDisabled} />
      {isDisabled && (
        <Button onClick={() => setDisabled(false)}>Восстановить доступ</Button>
      )}
    </div>
  )
}

export const AccessChanged: Story = {
  render: (args) => <PermissionChange {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    const trigger = () => canvas.getByRole('button', { name: args.label })
    await userEvent.click(trigger())
    await userEvent.type(canvas.getByRole('textbox'), 'А')
    await waitFor(() => expect(trigger()).toBeDisabled())
    await userEvent.click(
      canvas.getByRole('button', { name: 'Восстановить доступ' }),
    )
    await expect(canvas.queryByRole('dialog')).toBeNull()
    await userEvent.click(trigger())
    await expect(canvas.getByRole('textbox')).toHaveValue('')
    await expect(args.onConfirm).not.toHaveBeenCalled()
  },
}
