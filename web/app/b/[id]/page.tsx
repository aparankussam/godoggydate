// web/app/b/[id]/page.tsx
// A live business's public page: what it offers, when it is open and how to
// reach it. Server-rendered through a strict allowlist (lib/businessPublic.ts).

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import BusinessBookCta from '../../../components/business/BusinessBookCta';
import { HoursList, PhoneLink } from '../../../components/business/ListingBits';
import SiteFooter from '../../../components/SiteFooter';
import { loadPublicBusiness } from '../../../lib/businessPublic';
import { formatFromPrice, timeZoneName } from '../../../../shared/business';
import { PLACE_CATEGORIES } from '../../../../shared/places';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: { id: string };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const business = await loadPublicBusiness(params.id);
  if (!business) return { title: 'Business not found — GoDoggyDate', robots: { index: false, follow: true }, alternates: { canonical: null } };
  const title = business.name;
  const description = `${PLACE_CATEGORIES[business.category].label} in ${business.city}, ${business.state}. Request a booking on GoDoggyDate.`;
  return {
    title,
    description,
    openGraph: { title, description, type: 'website' },
    twitter: { card: 'summary', title, description },
    // Without its own canonical the root layout's would point this page at the home page.
    alternates: { canonical: `/b/${business.id}` },
    robots: { index: true, follow: true },
  };
}

const HEADING = 'font-display text-[22px] leading-none text-brown';

export default async function PublicBusinessPage({ params }: PageProps) {
  const business = await loadPublicBusiness(params.id);
  if (!business) notFound();

  return (
    <main className="min-h-screen">
      <div className="mx-auto max-w-md space-y-4 px-4 pb-10 pt-3">
        <Link href="/" className="inline-flex min-h-[44px] items-center font-display text-xl text-brown">GoDoggyDate</Link>

        <div className="card space-y-3 p-5">
          <p className="text-[12px] font-black uppercase tracking-wide text-brown-mid">{PLACE_CATEGORIES[business.category].label}</p>
          <h1 className="break-words font-display text-[30px] leading-tight text-brown">{business.name}</h1>
          {business.about && <p className="break-words text-[15px] font-bold text-brown">{business.about}</p>}
          <BusinessBookCta businessId={business.id} />
        </div>

        {business.services.length > 0 && (
          <section className="card space-y-2 p-5">
            <h2 className={HEADING}>Services</h2>
            <ul className="divide-y divide-border">
              {business.services.map((s, i) => (
                <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
                  <span className="min-w-0 break-words text-[15px] font-black text-brown">{s.name}</span>
                  <span className="text-[13px] font-extrabold text-brown-mid">
                    {[`${s.minutes} min`, formatFromPrice(s.priceFromCents), s.bookable ? 'Book' : 'Call us'].filter(Boolean).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card space-y-2 p-5">
          <h2 className={HEADING}>Opening hours</h2>
          <HoursList hours={business.hours} />
          {business.timeZone && <p className="text-[13px] font-semibold text-brown-mid">Local time ({timeZoneName(business.timeZone)}).</p>}
        </section>

        <section className="card space-y-1 p-5">
          <h2 className={HEADING}>Contact</h2>
          <p className="break-words text-[15px] font-bold text-brown">{[business.addressLine, business.city, business.state].filter(Boolean).join(', ')}</p>
          <PhoneLink phone={business.phone} className="inline-flex min-h-[44px] items-center text-[17px] font-black text-brown underline underline-offset-2" />
        </section>
      </div>
      <SiteFooter />
    </main>
  );
}
