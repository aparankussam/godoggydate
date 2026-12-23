// web/app/admin/page.tsx
// The founder's page: review business sign-ups. Not linked from anywhere and not indexed.

import type { Metadata } from 'next';
import AdminBusinesses from '../../components/admin/AdminBusinesses';

export const metadata: Metadata = { title: 'Admin | GoDoggyDate', robots: { index: false, follow: false } };

export default function AdminPage() {
  return <AdminBusinesses />;
}
