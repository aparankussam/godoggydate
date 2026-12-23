'use client';
// web/components/business/BusinessBookCta.tsx
// The button on the public business page. It remembers the business, so sign-up
// and the dog-profile step can return the visitor to it.

import { useRouter } from 'next/navigation';
import { setPendingBusiness } from '../../lib/businessPending';

export default function BusinessBookCta({ businessId }: { businessId: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => { setPendingBusiness(businessId); router.push(`/app/business/${businessId}`); }}
      className="btn-primary min-h-[52px] w-full"
    >
      Book in GoDoggyDate
    </button>
  );
}
