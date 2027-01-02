import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import { profile, cities } from '../utils/fixtures'
import { SellerProfile, type SellerProfileProps } from './SellerProfile'

const meta = {
  title: 'Seller/SellerProfile',
  component: SellerProfile,
  decorators: [sample],
  args: { profile, cities, onSave: fn() },
} satisfies Meta<typeof SellerProfile>

export default meta
type Story = StoryObj<typeof meta>

function Example(props: SellerProfileProps) {
  const [current, setCurrent] = useState(props.profile)

  return (
    <SellerProfile
      {...props}
      profile={current}
      onSave={(input, version) => {
        props.onSave(input, version)
        const shouldKeepAccess =
          current?.status === 'approved' &&
          input.phone === current.phone &&
          input.displayName === current.displayName

        setCurrent({
          ...profile,
          ...input,
          version: (version ?? 0) + 1,
          status: shouldKeepAccess ? 'approved' : 'pending_review',
        })
      }}
    />
  )
}

export const NewProfile: Story = { args: { profile: null } }
export const Approved: Story = {}
export const PendingReview: Story = {
  args: { profile: { ...profile, status: 'pending_review' } },
}
export const ChangesRequested: Story = {
  args: {
    profile: {
      ...profile,
      status: 'changes_requested',
      reviewComment: 'Проверьте последние две цифры телефона',
    },
  },
}
export const Rejected: Story = {
  args: {
    profile: {
      ...profile,
      status: 'rejected',
      reviewComment: 'Не удалось подтвердить контакт',
    },
  },
}
export const Saving: Story = {
  args: { isPending: true },
  play: async ({ canvas, userEvent, args }) => {
    const button = canvas.getByRole('button', { name: 'Отправляем' })
    await expect(button).toBeDisabled()
    await userEvent.dblClick(button)
    await expect(args.onSave).not.toHaveBeenCalled()
  },
}
export const Error: Story = {
  args: {
    error:
      'Не удалось сохранить профиль. Проверьте соединение и повторите отправку',
    profile: null,
  },
}
export const VersionConflict: Story = { args: { onReloadConflict: fn() } }
export const CityOnly: Story = {
  render: (args) => <Example {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    const shippingCityId = cities[0].id
    const city = canvas.getByLabelText('Город отправки по умолчанию')
    await userEvent.selectOptions(city, shippingCityId)
    await userEvent.click(
      canvas.getByRole('button', { name: 'Сохранить город' }),
    )
    await expect(args.onSave).toHaveBeenCalledTimes(1)
    await expect(args.onSave).toHaveBeenCalledWith(
      {
        displayName: profile.displayName,
        phone: profile.phone,
        shippingCityId,
        acceptsDispatchTerms: true,
      },
      profile.version,
    )
    await expect(canvas.getByText('Допуск получен')).toBeVisible()
    await expect(
      canvas.getByRole('status', { name: 'Статус профиля' }),
    ).toHaveFocus()
    await expect(
      canvas.getByLabelText('Город отправки по умолчанию'),
    ).toHaveValue(shippingCityId)
    await expect(
      canvas.getByRole('button', { name: 'Сохранить город' }),
    ).toBeDisabled()
  },
}
export const ContactChange: Story = {
  render: (args) => <Example {...args} />,
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.tab()
    await expect(canvas.getByLabelText('Имя продавца')).toHaveFocus()
    await userEvent.keyboard('а')
    await expect(
      canvas.getByText(/редактор проверит профиль заново/),
    ).toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    await expect(await canvas.findByText('Профиль на проверке')).toBeVisible()
    await expect(
      canvas.getByRole('status', { name: 'Статус профиля' }),
    ).toHaveFocus()
    await expect(args.onSave).toHaveBeenCalledTimes(1)
  },
}
