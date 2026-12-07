import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import './globals.css'

const siteUrl = 'https://www.ibstreaming.com.br'
const siteTitle = 'IBSTREAMING — histórias para todos os momentos'
const siteDescription = 'Filmes, séries e animes para assistir no seu ritmo. Sua próxima história começa aqui.'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteTitle,
  description: siteDescription,
  applicationName: 'IBSTREAMING',
  generator: 'Next.js',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'pt_BR',
    url: siteUrl,
    siteName: 'IBSTREAMING',
    title: siteTitle,
    description: siteDescription,
    images: [
      {
        url: '/images/ibstreaming-hero.png',
        alt: 'IBSTREAMING — sua experiência de entretenimento',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    description: siteDescription,
    images: ['/images/ibstreaming-hero.png'],
  },
  robots: {
    index: true,
    follow: true,
  },
  icons: { icon: '/icon.svg', apple: '/apple-icon.png' },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#080a0c',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className="dark">
      <body className="antialiased">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
