import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Panel } from '../../ui/Panel'
import { cities, item } from '../utils/fixtures'
import { editorSample } from '../utils/sample'
import styles from '../utils/editor.module.scss'
import { ListingTerms } from './ListingTerms'

const { details } = item.listing
const meta = {
  title: 'Editor/ListingTerms',
  component: ListingTerms,
  decorators: [editorSample],
  args: { cities, details },
  render: (props) => (
    <Panel className={styles.card}>
      <ListingTerms {...props} />
    </Panel>
  ),
} satisfies Meta<typeof ListingTerms>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const FreeShipping: Story = {
  args: {
    details: {
      ...details,
      destinations: details.destinations.map((route) => ({
        ...route,
        priceMinor: 0,
      })),
    },
  },
}
