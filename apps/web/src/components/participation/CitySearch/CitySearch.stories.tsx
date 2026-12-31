import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import { expect, fn } from 'storybook/test'
import { sample } from '../../ui/utils/sample'
import { cities } from '../utils/fixtures'
import { CitySearch, type CitySearchProps } from './CitySearch'

function SearchExample(props: CitySearchProps) {
  const [query, setQuery] = useState(props.query)
  const results = props.cities.filter(({ name }) =>
    name.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <CitySearch
      {...props}
      query={query}
      cities={results}
      onQueryChange={(value) => {
        setQuery(value)
        props.onQueryChange(value)
      }}
    />
  )
}

const meta = {
  title: 'Participation/CitySearch',
  component: CitySearch,
  decorators: [sample],
  args: {
    cities,
    query: '',
    onQueryChange: fn(),
    onSelect: fn(),
    onRetry: fn(),
  },
  render: (args) => <SearchExample {...args} />,
} satisfies Meta<typeof CitySearch>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Search: Story = {
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.type(canvas.getByRole('searchbox'), 'иван')
    await userEvent.tab()
    await expect(canvas.getByRole('button', { name: 'Иваново' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await expect(args.onSelect).toHaveBeenCalledTimes(1)
    await expect(args.onSelect).toHaveBeenCalledWith(cities[0])
  },
}
export const Loading: Story = { args: { state: 'loading' } }
export const Empty: Story = { args: { query: 'Калуга' } }
export const Error: Story = {
  args: { state: 'error' },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Повторить' }))
    await expect(args.onRetry).toHaveBeenCalledTimes(1)
    await expect(args.onSelect).not.toHaveBeenCalled()
  },
}
