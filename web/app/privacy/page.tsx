import type { Metadata } from 'next';
import { absoluteUrl, defaultSocialImages } from '../../lib/site';
import SiteFooter from '../../components/SiteFooter';

export const metadata: Metadata = {
  title: 'Privacy Policy | GoDoggyDate',
  description:
    'How GoDoggyDate collects, uses, and protects your account and dog-profile data. We do not sell your personal information.',
  alternates: {
    canonical: '/privacy',
  },
  openGraph: {
    title: 'Privacy Policy | GoDoggyDate',
    description: 'How GoDoggyDate handles your data — plainly explained.',
    url: absoluteUrl('/privacy'),
    type: 'article',
    images: defaultSocialImages,
  },
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen">
      <div className="px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-3xl card px-6 py-8 sm:px-10">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-rose">Privacy</p>
        <h1 className="mt-3 font-display text-4xl text-brown">Privacy Policy</h1>
        <p className="mt-2 text-xs text-brown-light">Last updated: December 2026</p>
        <div className="mt-6 space-y-4 text-sm leading-7 text-brown-mid">
          <p>GoDoggyDate is operated by GoBots LLC, a Michigan limited liability company, and built to help dog owners find safer, more compatible local playdates.</p>
          <p><strong className="text-brown">What we collect:</strong> your sign-in details (name, email address, and account ID from Google or Apple); your dog&apos;s profile and photos; your ZIP code and approximate location (rounded to about 1 km); swipes, matches, chat messages, ratings, reminders, care sheet notes (such as medicines, allergies and vet or emergency contacts, shown only to your dog&apos;s household and on care sheets you share), and reports; push notification tokens; and how you use the site.</p>
          <p><strong className="text-brown">What other people can see:</strong> your dog&apos;s profile, photos, and general area are visible to other members, and to anyone with the link to your dog&apos;s public page. We remove location metadata from photos uploaded on the website.</p>
          <p><strong className="text-brown">Who processes it:</strong> Google Firebase (sign-in, data storage, notifications), Google Analytics (usage measurement, including a user ID), Google Gemini (AI features, which receive dog photos, profile details, and notes you write), Stripe (payments; we never see your full card number), and Vercel (website hosting). We do not sell your personal information.</p>
          <p><strong className="text-brown">AI tools:</strong> nothing is sent to Google Gemini until you allow it, the first time you use an AI tool. You can take that permission back at any time in your Pupfile, under Settings, with the &ldquo;AI tools with Google Gemini&rdquo; switch. The AI tools then stay off until you allow them again.</p>
          <p><strong className="text-brown">Keeping and deleting data:</strong> we keep your data while your account is open. You can delete your account in Profile, or see <a href="/delete-account" className="font-semibold text-rose underline underline-offset-2">how to delete your account</a>; email requests are answered within 30 days. Deleting your account removes your profile, photos, matches, and chats. We keep payment records and reports, including a copy of the conversation at the time of a report, where needed for legal, fraud, and safety reasons.</p>
          <p><strong className="text-brown">Neighbarkhood posts:</strong> neighbors stop seeing a post when it expires, or a day after you close it. We then keep the post, its replies and its photo for 30 days in your Past list, which only you can see, and then delete them. The meeting place and walk time fields are removed from past posts; anything you or others wrote in the text or replies stays. A photo link that someone already has keeps working until the photo is deleted. Deleting a post removes it, its replies and its private chats right away. Private chats are deleted 7 days after the pick.</p>
          <p><strong className="text-brown">Safety reports:</strong> if you report another user, the team reviews the report and the recent messages from that conversation. Moderation is manual during early access.</p>
          <p><strong className="text-brown">If you list a business:</strong> when you sign a business up we keep your name and your role at the business, which only GoDoggyDate can see, and the account you signed in with. We also keep what you enter for the listing: its name, category, city, state, phone number, address, a short description, opening hours, services and prices, and the names of team members, plus the time zone you choose for it. While a listing is under review, only you and GoDoggyDate can see it. Once we approve it, signed-in GoDoggyDate members can see it too, including your team members&apos; names, which they can pick from when booking. It also gets a public page that anyone with the link can see and search engines may list. That page shows the listing&apos;s name, category, description, services, hours, address and phone number, not your name or your team&apos;s names. We send notifications about your listing and its booking requests to the devices where you turn them on. If you delete your account, we delete your name and role, take the listing off GoDoggyDate, and erase its phone number, address, description and team names. Its name, category, city, services and hours stay on our records; email us to have them removed. To have a listing or your details removed, email <a href="mailto:godoggydate@gobotsai.com" className="font-semibold text-rose underline underline-offset-2">godoggydate@gobotsai.com</a>.</p>
          <p><strong className="text-brown">Booking with a business:</strong> when you ask a business on GoDoggyDate for an appointment, we keep the request and share with that business your dog&apos;s name, photo, breed, size, age and temperament, your first name, the service and time you asked for, and the phone number and note if you add them. We share them only after you tick the box on the booking form, and only with the business you chose. So that we can help when a business doesn&apos;t answer, GoDoggyDate can see each business&apos;s coming bookings, but only the dog&apos;s name, the service, the time, when you asked and whether it is confirmed. People in your dog&apos;s household can see your bookings too. If you delete your account, your bookings are deleted. A business with an upcoming one may be told it is cancelled.</p>
          <p>Questions about privacy, or requests to access or correct your data, can be sent to <a href="mailto:godoggydate@gobotsai.com" className="font-semibold text-rose underline underline-offset-2">godoggydate@gobotsai.com</a>.</p>
        </div>
      </div>
      </div>
      <SiteFooter />
    </main>
  );
}
