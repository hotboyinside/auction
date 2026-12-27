import type { Decorator } from '@storybook/nextjs-vite'
import styles from './examples.module.scss'

export const catalog: Decorator = (Story) => (
  <main className={styles.catalog}>
    <Story />
  </main>
)
export const card: Decorator = (Story) => (
  <main className={styles.card}>
    <Story />
  </main>
)
export const section: Decorator = (Story) => (
  <main className={styles.section}>
    <Story />
  </main>
)
