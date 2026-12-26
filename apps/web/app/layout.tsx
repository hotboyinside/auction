import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { ToastContainer } from '../src/components/ui/Toast'
import './globals.scss'

export const metadata: Metadata = {
  title: 'Секция · Аукционы',
}

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ru">
      <body>
        <ToastContainer />
        {children}
      </body>
    </html>
  )
}
