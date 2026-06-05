import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@/design/tokens.css';
import '@/design/global.css';

export const metadata: Metadata = {
  title: 'The Office of Agents',
  description: 'Gemini agents doing real work — nothing scripted',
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
