import type { Decorator } from '@storybook/nextjs-vite'
import styles from './editor.module.scss'

export const editorSample: Decorator = (Story) => (
  <main className={styles.sample}>
    <Story />
  </main>
)
