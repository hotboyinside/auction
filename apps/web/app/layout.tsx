import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import './globals.scss'

export const metadata: Metadata = {
  title: 'Секция · Аукционы',
}

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  )
}
