import type { ReactNode } from 'react'
import localFont from 'next/font/local'
const inter = localFont({
  src: '../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  variable: '--inter',
  weight: '100 900',
  display: 'swap',
})
const mono = localFont({
  src: '../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2',
  variable: '--mono',
  weight: '500',
  display: 'swap',
})

import './globals.css'
export const metadata = {
  title: 'Guided practice · LearningHub',
  description: 'Read a worked example, practise one step and plan your next review.',
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  )
}
