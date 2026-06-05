import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@/design/tokens.css';
import '@/design/global.css';

const SITE_URL = 'https://office-of-agents-aws2fu4jx-shais-projects-be083a1f.vercel.app';
const TITLE = 'The Office of Agents';
const DESCRIPTION =
  'Real Gemini agents doing real work on a pixel office floor. Four models routed by task, a watchdog that catches lying agents, nothing scripted.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: TITLE,
  openGraph: {
    type: 'website',
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: TITLE,
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          padding: 0,
          width: '100vw',
          height: '100vh',
          overflow: 'hidden',
        }}
      >
        {children}
      </body>
    </html>
  );
}
