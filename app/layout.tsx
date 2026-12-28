import type { Metadata } from 'next'
import { JetBrains_Mono, Space_Grotesk } from 'next/font/google'
import './globals.css'


const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
})

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-sans',
})

export const metadata: Metadata = {
  title: 'Flow IDE: Embedded Visual Programming',
  description: 'Visual embedded programming, simulation, and firmware compilation workspace',
  icons: {
    icon: '/flowide.ico',
    shortcut: '/flowide.ico',
    apple: '/flowide.png',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${jetbrains.variable} ${spaceGrotesk.variable}`}>
      <body suppressHydrationWarning>
        {children}
      </body>
    </html>
  )
}