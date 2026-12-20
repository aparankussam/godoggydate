'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { trackPageView } from '../lib/analytics';

export default function AnalyticsTracker() {
  const pathname = usePathname();
  // A change to the query alone (?view=feed to ?view=spots) is a new page view too.
  const query = useSearchParams()?.toString() ?? '';

  useEffect(() => {
    if (!pathname) return;
    trackPageView(query ? `${pathname}?${query}` : pathname);
  }, [pathname, query]);

  return null;
}
