import type { Metadata, Viewport } from 'next';
import { Cormorant_Garamond, Dancing_Script, Montserrat } from 'next/font/google';
import './globals.css';

const dancingScript = Dancing_Script({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-esp-script',
});

const cormorant = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-esp-serif',
});

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-esp-sans',
});

export const metadata: Metadata = {
  title: 'Ayesha — Everything Spice and Pastry',
  description:
    'Ayesha — Handmade with love. Everything spice and pastry: custom celebration cakes, flaky pastries, and bold spiced street food.',
};

export const viewport: Viewport = {
  themeColor: '#D38203',
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`no-js ${dancingScript.variable} ${cormorant.variable} ${montserrat.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: "document.documentElement.classList.replace('no-js','js');",
          }}
        />
        <link
          rel="preload"
          href="/assets/fonts/archivo-var-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/assets/fonts/SourceSans3-Regular.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}