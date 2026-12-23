/* eslint-disable no-undef */
// FCM background-message service worker. Values below are the public
// Firebase web config (already shipped in every page); security comes from
// Firestore rules, not key secrecy. Messages sent by the Cloud Function
// include a `notification` payload + webpush link, so FCM displays them
// and handles clicks. The one exception is the push listener at the bottom:
// Firebase shows nothing while a window is in front (it hands the message to
// the page, which does not listen), and Safari revokes permission for any push
// that is not shown at once.
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyBUb1-qlQrGZ4bKEJSGWYldw0Ovz0mET3k',
  authDomain: 'godoggydate.firebaseapp.com',
  projectId: 'godoggydate',
  storageBucket: 'godoggydate.firebasestorage.app',
  messagingSenderId: '597697529529',
  appId: '1:597697529529:web:f6fad41448299716543d68',
});

firebase.messaging();

const ua = navigator.userAgent;
// A home-screen web app on an iPhone has no "Safari" in its user agent, so look for WebKit that is not Chromium.
const APPLE = /AppleWebKit/.test(ua) && !/Chrome|Chromium|CriOS|Edg|Android/.test(ua);
// shortcut: other types stay quiet in front on Chrome and Firefox, as before; add a type here when its page needs the notification shown while open
const IN_FRONT_TYPES = ['booking', 'businessBooking', 'admin'];

self.addEventListener('push', (event) => {
  let payload;
  try { payload = event.data.json(); } catch { return; }
  if (!payload || !payload.notification) return;
  if (!(APPLE || IN_FRONT_TYPES.includes(payload.data?.type))) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // Same test Firebase uses; if it differs, a notification shows twice or not at all.
      const inFront = clients.some((c) => c.visibilityState === 'visible' && !c.url.startsWith('chrome-extension://'));
      if (!inFront) return; // Firebase shows this one
      // FCM_MSG is what Firebase's own tap handler reads to open fcmOptions.link.
      return self.registration.showNotification(payload.notification.title ?? '', { ...payload.notification, data: { FCM_MSG: payload } });
    }),
  );
});
