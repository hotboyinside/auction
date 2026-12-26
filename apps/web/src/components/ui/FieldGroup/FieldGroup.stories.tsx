import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { sample } from '../utils/sample'
import { FieldGroup } from './FieldGroup'
import fieldStyles from '../Field/Field.module.scss'
import { Select } from '../Select'
import { Textarea } from '../Textarea'
import { Input } from '../Input'
import { expect } from 'storybook/test'

const meta = {
  title: 'Components/FieldGroup',
  component: FieldGroup,
  decorators: [sample],
  args: {
    legend: 'Получатель',
    children: (
      <>
        <Input label="Имя и фамилия" defaultValue="Алексей Орлов" />
        <Input label="Телефон" type="tel" placeholder="+7 000 000-00-00" />
      </>
    ),
  },
} satisfies Meta<typeof FieldGroup>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const InvalidHover: Story = {
  args: {
    legend: 'Исправьте данные доставки',
    // Синтетическое событие в Storybook не активирует CSS :hover.
    children: (
      <>
        <Input className={fieldStyles.hover} label="Имя" error="Укажите имя" />
        <Select
          className={fieldStyles.hover}
          label="Город"
          error="Укажите город"
        >
          <option>Выберите город</option>
        </Select>
        <Textarea
          className={fieldStyles.hover}
          label="Адрес"
          error="Укажите адрес"
        />
      </>
    ),
  },
  play: async ({ canvas }) => {
    for (const label of ['Имя', 'Город', 'Адрес']) {
      const field = canvas.getByLabelText(label)
      const borderColor = getComputedStyle(field)
        .getPropertyValue('--color-danger-text')
        .trim()

      await expect(field).toHaveStyle({ borderColor })
    }
  },
}

export const ExternalValidation: Story = {
  args: {
    legend: 'Исправьте данные доставки',
    children: (
      <>
        <Input label="Имя" aria-invalid={true} />
        <Select label="Город" aria-invalid="true">
          <option>Выберите город</option>
        </Select>
        <Textarea label="Комментарий" aria-invalid="spelling" />
      </>
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Имя')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    await expect(canvas.getByLabelText('Город')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    await expect(canvas.getByLabelText('Комментарий')).toHaveAttribute(
      'aria-invalid',
      'spelling',
    )
  },
}

export const Disabled: Story = {
  args: { disabled: true, legend: 'Получатель уже подтверждён' },
  play: async ({ canvas }) => {
    for (const field of canvas.getAllByRole('textbox')) {
      await expect(field).toBeDisabled()
    }
  },
}
