// shared/webPushWorker.test.ts
// The web push service worker is a plain file in web/public, so nothing imports
// it. This runs it in a sandbox with a fake browser around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../web/public/firebase-messaging-sw.js', import.meta.url), 'utf8');
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0';
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const IPHONE_HOME_SCREEN = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const visible = { visibilityState: 'visible', url: 'https://godoggydate.com/business/manage' };
const hidden = { visibilityState: 'hidden', url: 'https://godoggydate.com/app' };
const extension = { visibilityState: 'visible', url: 'chrome-extension://abc/background.html' };
const push = (type: string) => ({
  notification: { title: 'New booking request', body: 'Bella · Full groom' },
  data: { type, link: 'https://godoggydate.com/business/manage' },
  fcmOptions: { link: 'https://godoggydate.com/business/manage' },
});
const json = (payload: unknown) => ({ json: () => payload });

/** Loads the worker in a fresh sandbox and returns what it shows for one push. */
async function shownFor(userAgent: string, windows: object[], data: { json(): unknown } | null) {
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const shown: { title: string; options: any }[] = [];
  const self = {
    addEventListener: (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); },
    clients: { matchAll: async () => windows },
    registration: { showNotification: async (title: string, options: unknown) => { shown.push({ title, options }); } },
    navigator: { userAgent },
  };
  vm.runInNewContext(source, { self, navigator: self.navigator, importScripts: () => {}, firebase: { initializeApp: () => {}, messaging: () => ({}) } });
  const waits: Promise<unknown>[] = [];
  for (const fn of listeners.push ?? []) fn({ data, waitUntil: (p: Promise<unknown>) => { waits.push(p); } });
  await Promise.all(waits);
  return shown;
}

test('a business or founder notification shows even with GoDoggyDate open in front', async () => {
  for (const ua of [CHROME, ANDROID, FIREFOX, SAFARI, IPHONE_HOME_SCREEN]) for (const type of ['booking', 'businessBooking', 'admin']) {
    const payload = push(type);
    const shown = await shownFor(ua, [hidden, visible], json(payload));
    assert.equal(shown.length, 1, `${type} on ${ua}`);
    assert.equal(shown[0].title, 'New booking request');
    assert.equal(shown[0].options.body, 'Bella · Full groom');
    assert.equal(shown[0].options.data.FCM_MSG, payload);      // Firebase's own tap handler opens the link from this
  }
});

test('with no window in front the worker stays out of it, so nothing shows twice', async () => {
  for (const ua of [CHROME, IPHONE_HOME_SCREEN]) for (const windows of [[], [hidden], [extension]]) {
    assert.equal((await shownFor(ua, windows, json(push('businessBooking')))).length, 0, `${ua} ${JSON.stringify(windows)}`);
  }
});

test('other notifications stay quiet in front, except on Apple browsers', async () => {
  for (const ua of [CHROME, ANDROID, FIREFOX]) assert.equal((await shownFor(ua, [visible], json(push('packday')))).length, 0, ua);
  for (const ua of [SAFARI, IPHONE_HOME_SCREEN]) assert.equal((await shownFor(ua, [visible], json(push('packday')))).length, 1, ua);
});

test('a push the worker cannot read, or with nothing to show, is left alone', async () => {
  assert.equal((await shownFor(CHROME, [visible], null)).length, 0);
  assert.equal((await shownFor(CHROME, [visible], { json: () => { throw new Error('not json'); } })).length, 0);
  assert.equal((await shownFor(CHROME, [visible], json({ data: { type: 'businessBooking' } }))).length, 0);
  assert.equal((await shownFor(IPHONE_HOME_SCREEN, [visible], json({ data: {} }))).length, 0);
});
