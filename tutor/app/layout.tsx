import type { ReactNode } from 'react'
import '@fontsource-variable/inter/wght.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import './globals.css'
export const metadata = {
  title: 'Guided practice · LearningHub',
  description: 'Read a worked example, practise one step and plan your next review.',
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
