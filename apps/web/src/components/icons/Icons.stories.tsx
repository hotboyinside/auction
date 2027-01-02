import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect } from 'storybook/test'
import { Panel } from '../ui/Panel'
import { sample } from '../ui/utils/sample'
import { AlertCircleIcon } from './AlertCircleIcon'
import { AlertTriangleIcon } from './AlertTriangleIcon'
import { CheckCircleIcon } from './CheckCircleIcon'
import { ChevronDownIcon } from './ChevronDownIcon'
import { ChevronUpIcon } from './ChevronUpIcon'
import { HeartIcon } from './HeartIcon'
import { ImageOffIcon } from './ImageOffIcon'
import { InfoIcon } from './InfoIcon'
import { RefreshIcon } from './RefreshIcon'
import { Share2Icon } from './Share2Icon'
import styles from './Icons.module.scss'

const icons = {
  AlertCircleIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  HeartIcon,
  ImageOffIcon,
  InfoIcon,
  RefreshIcon,
  Share2Icon,
}

const sizes = [16, 20, 24, 32]

function Icons({ tone }: { tone: 'primary' | 'action' | 'danger' }) {
  return (
    <>
      <h1 className={styles.title}>Иконки</h1>
      {Object.entries(icons).map(([name, Icon]) => (
        <Panel key={name}>
          <h2 className={styles.name}>{name}</h2>
          <div className={styles.sizes} data-tone={tone}>
            {sizes.map((size) => (
              <figure key={size}>
                <Icon size={size === 24 ? undefined : size} />
                <figcaption>{size} px</figcaption>
              </figure>
            ))}
          </div>
        </Panel>
      ))}
    </>
  )
}

const meta = {
  title: 'Components/Icons',
  component: Icons,
  decorators: [sample],
  args: { tone: 'primary' },
  argTypes: {
    tone: { control: 'radio', options: ['primary', 'action', 'danger'] },
  },
} satisfies Meta<typeof Icons>

export default meta
type Story = StoryObj<typeof meta>

export const Gallery: Story = {
  play: async ({ canvas }) => {
    for (const size of sizes) {
      const labels = canvas.getAllByText(size + ' px')
      await expect(labels).toHaveLength(Object.keys(icons).length)

      for (const label of labels) {
        const figure = label.closest('figure')
        const icon = figure?.querySelector('svg')

        if (!figure || !icon) {
          throw new Error('В примере отсутствует SVG-иконка')
        }

        await expect(icon).toHaveAttribute('aria-hidden', 'true')
        await expect(icon).toHaveStyle({
          width: size + 'px',
          height: size + 'px',
          stroke: getComputedStyle(figure).color,
        })
      }
    }
  },
}
