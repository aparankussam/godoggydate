import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Caveat, Chewy, Nunito } from 'next/font/google';
import Script from 'next/script';
import AnalyticsTracker from '../components/AnalyticsTracker';
import ErrorReporter from '../components/ErrorReporter';
import { absoluteUrl, PRIVATE_QUERY_PARAMS, siteUrl } from '../lib/site';
import './globals.css';

const chewy = Chewy({
  subsets: ['latin'],
  variable: '--font-chewy',
  weight: '400',
});

const caveat = Caveat({
  subsets: ['latin'],
  variable: '--font-caveat',
  weight: ['700'],
});

const nunito = Nunito({
  subsets: ['latin'],
  variable: '--font-nunito',
  weight: ['400', '600', '700', '800', '900'],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'GoDoggyDate — Your dog\'s whole life, in one place',
  description:
    'Discover your dog\'s Dogtype, watch them grow through every life stage, celebrate the real milestones, and find the playmates who actually fit. Free to start.',
  keywords: 'dog personality, dogtype, dog identity, dog life stage, dog milestones, dog playdate, dog socialization',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'GoDoggyDate — Your dog\'s whole life, in one place',
    description: 'Your dog\'s Dogtype, their life stage, their milestones — and the playmates who actually fit.',
    url: absoluteUrl('/'),
    siteName: 'GoDoggyDate',
    type: 'website',
    // Social card image is provided by app/opengraph-image.tsx (a proper
    // 1200x630 card). The old hardcoded /images/kaju-hero.jpg was a 7.6MB
    // 6048x8064 portrait — wrong dimensions and over X's 5MB limit.
  },
  twitter: {
    card: 'summary_large_image',
    title: 'GoDoggyDate — Your dog\'s whole life, in one place',
    description: 'Your dog\'s Dogtype, their life stage, their milestones — and the playmates who actually fit.',
  },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
  },
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const gaMeasurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();

  return (
    <html lang="en" className={`${chewy.variable} ${caveat.variable} ${nunito.variable}`}>
      <body className="bg-sky bg-gingham text-brown antialiased">
        {gaMeasurementId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`}
              strategy="afterInteractive"
            />
            <Script id="google-analytics" strategy="afterInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                window.gtag = gtag;
                gtag('js', new Date());
                // Events before the first page view use this address too: no invite codes.
                var here = new URL(location.href);
                ${JSON.stringify(PRIVATE_QUERY_PARAMS)}.forEach(function (k) { here.searchParams.delete(k); });
                gtag('config', '${gaMeasurementId}', { send_page_view: false, page_location: here.href });
              `}
            </Script>
          </>
        )}
        <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" />
        {/* useSearchParams needs a Suspense boundary, or every page renders on the client. */}
        <Suspense fallback={null}>
          <AnalyticsTracker />
        </Suspense>
        <ErrorReporter />
        {children}
      </body>
    </html>
  );
}
