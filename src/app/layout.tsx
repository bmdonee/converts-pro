import type {Metadata} from 'next';
import {Familjen_Grotesk, IBM_Plex_Sans, JetBrains_Mono} from 'next/font/google';
import {BRAND_CONFIG} from '@/config/brand';
import {AppShell} from '@/components/shell/AppShell';
import './globals.css';

const familjen = Familjen_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-familjen',
  display: 'swap',
});

const plex = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono-jet',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(BRAND_CONFIG.siteUrl),
  title: {
    default: `${BRAND_CONFIG.name} | Simple Online Image, PDF & OCR Workspace`,
    template: `%s`,
  },
  description: BRAND_CONFIG.description,
  openGraph: {
    title: `${BRAND_CONFIG.name} | Simple Online Image, PDF & OCR Workspace`,
    description: BRAND_CONFIG.description,
    type: 'website',
    siteName: BRAND_CONFIG.name,
  },
  twitter: {
    card: 'summary_large_image',
    title: `${BRAND_CONFIG.name} | Simple Online Image, PDF & OCR Workspace`,
    description: BRAND_CONFIG.description,
  },
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${familjen.variable} ${plex.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var clean=function(){document.querySelectorAll('[bis_skin_checked],[bis_register]').forEach(function(el){el.removeAttribute('bis_skin_checked');el.removeAttribute('bis_register');});};clean();new MutationObserver(clean).observe(document.documentElement,{attributes:true,subtree:true,attributeFilter:['bis_skin_checked','bis_register']});}catch(e){}})();`,
          }}
        />
      </head>
      <body suppressHydrationWarning>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
