// web/app/business/layout.tsx
// The business corner: its own install icon and a small header.

import type { Metadata } from 'next';
import { BusinessHeader } from '../../components/business/BusinessGate';

export const metadata: Metadata = {
  title: 'GoDoggyDate for Business',
  manifest: '/business.webmanifest',
};

export default function BusinessLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <BusinessHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16">{children}</main>
    </div>
  );
}
