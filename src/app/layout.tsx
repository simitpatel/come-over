import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { fontVars } from '@/lib/fonts';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? 'http://localhost:3000'),
  title: { default: 'Come Over: invites without the sign-up', template: '%s' },
  description: 'Make a good-looking invite and send the link. Guests reply with just a name.',
  referrer: 'same-origin',
};
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en" className={fontVars}><body>{children}</body></html>;
}
