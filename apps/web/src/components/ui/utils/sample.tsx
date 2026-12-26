import type { Decorator } from '@storybook/nextjs-vite'
import styles from './sample.module.scss'

export const sample: Decorator = (Story) => (
  <main className={styles.sample}>
    <Story />
  </main>
)
