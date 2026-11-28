import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { RealtimeProvider } from '@/lib/realtime';
import { Footer } from '@/components/Footer';

export const metadata: Metadata = {
  title: 'CrisisGrid — disaster response & team coordination',
  description: 'Human-approved disaster response drills and team coordination for Pakistan and India (drill data).',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1d5bb8',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      {/* Browser extensions (e.g. ColorZilla's cz-shortcut-listen) add attributes to <body> before React loads.
          This ignores attribute differences on <body> itself only; mismatches inside the page are still reported. */}
      <body className="flex min-h-screen flex-col antialiased" suppressHydrationWarning>
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <AuthProvider>
          <RealtimeProvider>
            <div className="flex-1">{children}</div>
            <Footer />
          </RealtimeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
