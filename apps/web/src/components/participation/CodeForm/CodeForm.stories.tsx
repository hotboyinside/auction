import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, fn, waitFor } from 'storybook/test'
import { TimedCodeForm } from '../utils/TimedCodeForm'
import { sample } from '../../ui/utils/sample'
import { challenge, email, now } from '../utils/fixtures'
import { CodeForm } from './CodeForm'

const resendAt = Date.parse(challenge.resendAfter)

const meta = {
  title: 'Participation/CodeForm',
  component: CodeForm,
  decorators: [sample],
  args: {
    email,
    challenge,
    nowMs: now,
    onVerify: fn(),
    onResend: fn(),
    onEditEmail: fn(),
  },
} satisfies Meta<typeof CodeForm>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: { nowMs: resendAt },
}
export const Invalid: Story = {
  args: { error: 'invalid' },
  play: async ({ canvas }) => {
    const field = canvas.getByRole('textbox')
    const description = 'Отправили код на ' + email
    await expect(canvas.getByText(description)).toBeVisible()
    await expect(field).toHaveAccessibleDescription(
      description + ' Код не подошёл. Проверьте цифры из последнего письма',
    )
  },
}
export const LongEmail: Story = {
  args: { email: 'a'.repeat(64) + '@example.test', error: 'invalid' },
}
export const Incomplete: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.type(canvas.getByRole('textbox'), 'abcd{Enter}')
    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      'Введите шесть цифр',
    )
    await expect(args.onVerify).not.toHaveBeenCalled()
  },
}
export const Expired: Story = {
  args: { nowMs: Date.parse(challenge.expiresAt) },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole('textbox')).toBeDisabled()
    await expect(canvas.queryByRole('button', { name: 'Войти' })).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить новый код' }),
    )
    await expect(args.onVerify).not.toHaveBeenCalled()
    await expect(args.onResend).toHaveBeenCalledTimes(1)
  },
}
export const ResendCooldown: Story = {}
export const VerificationLimited: Story = {
  args: { nowMs: resendAt, isVerificationLimited: true },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole('textbox')).toBeDisabled()
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      'Попытки ввода закончились',
    )
    await expect(canvas.queryByRole('button', { name: 'Войти' })).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить новый код' }),
    )
    await expect(args.onResend).toHaveBeenCalledTimes(1)
    await expect(args.onVerify).not.toHaveBeenCalled()
  },
}
export const ResendLimited: Story = {
  args: { nowMs: resendAt, sendRetryAtMs: resendAt + 1_001 },
  play: async ({ canvas, args, userEvent }) => {
    const resend = canvas.getByRole('button', { name: 'Новый код через 2 с' })
    await expect(resend).toBeDisabled()
    await userEvent.click(resend)
    await expect(args.onResend).not.toHaveBeenCalled()
    await userEvent.type(canvas.getByRole('textbox'), '012345{Enter}')
    await expect(args.onVerify).toHaveBeenCalledWith(challenge.id, {
      code: '012345',
    })
  },
}
export const BothLimited: Story = {
  args: { isVerificationLimited: true, sendRetryAtMs: now + 5_000 },
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByRole('textbox')).toBeDisabled()
    await expect(
      canvas.getByRole('button', { name: 'Новый код через 60 с' }),
    ).toBeDisabled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Изменить почту' }),
    )
    await expect(args.onEditEmail).toHaveBeenCalledTimes(1)
    await expect(args.onVerify).not.toHaveBeenCalled()
    await expect(args.onResend).not.toHaveBeenCalled()
  },
}
export const ResendAvailableAgain: Story = {
  args: { nowMs: resendAt + 30_000, sendRetryAtMs: resendAt + 30_000 },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить новый код' }),
    )
    await expect(args.onResend).toHaveBeenCalledTimes(1)
  },
}
export const Retry: Story = {
  render: (args) => <TimedCodeForm {...args} />,
  play: async ({ canvas, args, userEvent }) => {
    const input = canvas.getByRole('textbox')
    await userEvent.type(input, '012345')
    await userEvent.click(
      canvas.getByRole('button', { name: /Новый код через/ }),
    )
    await expect(args.onResend).not.toHaveBeenCalled()
    await userEvent.click(
      canvas.getByRole('button', { name: 'Пропустить ожидание' }),
    )
    await userEvent.click(
      canvas.getByRole('button', { name: 'Отправить новый код' }),
    )
    await expect(args.onResend).toHaveBeenCalledTimes(1)
    await expect(canvas.getByRole('textbox')).toHaveValue('')
    const timer = canvas.getByRole('button', { name: /Новый код через/ })
    await expect(timer).toBeDisabled()
    const initialLabel = timer.textContent
    await waitFor(() => expect(timer.textContent).not.toBe(initialLabel), {
      timeout: 4_000,
    })
    await expect(args.onVerify).not.toHaveBeenCalled()
    await userEvent.type(canvas.getByRole('textbox'), '003421{Enter}')
    await expect(args.onVerify).toHaveBeenCalledTimes(1)
    await expect(args.onVerify).not.toHaveBeenCalledWith(challenge.id, {
      code: '003421',
    })
    await expect(args.onVerify).toHaveBeenCalledWith(
      expect.stringMatching(/^[0-9a-f-]{36}$/),
      { code: '003421' },
    )
  },
}
export const Verifying: Story = { args: { pending: 'verify' } }
export const Resending: Story = { args: { pending: 'resend', nowMs: resendAt } }
export const NetworkError: Story = { args: { error: 'unavailable' } }
