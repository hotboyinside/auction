import type { Preview } from '@storybook/nextjs-vite'
import { useLayoutEffect, type ReactNode } from 'react'
import { ToastContainer } from '../src/components/ui/Toast'
import '../app/globals.scss'

function Surface({ theme, children }: { theme: string; children: ReactNode }) {
  useLayoutEffect(() => {
    const root = document.documentElement
    root.lang = 'ru'
    root.dataset.theme = theme

    return () => {
      delete root.dataset.theme
    }
  }, [theme])

  return (
    <>
      <ToastContainer />
      {children}
    </>
  )
}

const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Тема',
      toolbar: {
        title: 'Тема',
        icon: 'paintbrush',
        dynamicTitle: true,
        items: [
          { value: 'light', title: 'Светлая' },
          { value: 'dark', title: 'Тёмная' },
        ],
      },
    },
  },
  initialGlobals: { theme: 'light' },
  decorators: [
    (Story, { globals }) => (
      <Surface theme={globals.theme}>
        <Story />
      </Surface>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
    backgrounds: { disable: true },
    nextjs: { appDirectory: true },
    a11y: { test: 'error' },
    viewport: {
      options: {
        compact: {
          name: '320 px',
          styles: { width: '320px', height: '568px' },
        },
        phone: { name: '390 px', styles: { width: '390px', height: '844px' } },
        desktop: {
          name: '1440 px',
          styles: { width: '1440px', height: '900px' },
        },
      },
    },
  },
}

export default preview
