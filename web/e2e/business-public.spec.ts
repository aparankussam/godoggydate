import { expect, test, type APIRequestContext } from '@playwright/test';

// The public page at /b/{id}: what a stranger, or a search engine, can read about a business.
// Records are written straight to the Firestore emulator (demo-godoggydate), never a real project.
const FS = 'http://127.0.0.1:8080/v1/projects/demo-godoggydate/databases/(default)/documents';
// "Bearer owner" is the emulator's rules bypass; it works nowhere else.
const headers = { Authorization: 'Bearer owner' };
const str = (stringValue: string) => ({ stringValue });
const int = (n: number) => ({ integerValue: String(n) });
const bool = (booleanValue: boolean) => ({ booleanValue });
const map = (fields: Record<string, unknown>) => ({ mapValue: { fields } });
const list = (...values: unknown[]) => ({ arrayValue: { values } });

const service = (id: string, name: string, active: boolean) =>
  map({ id: str(id), name: str(name), minutes: int(120), priceFromCents: int(7500), bookable: bool(true), active: bool(active) });

async function seedBusiness(request: APIRequestContext, id: string, status: 'live' | 'pending') {
  const day = map({ open: str('09:00'), close: str('17:00') });
  const business = await request.patch(`${FS}/businesses/${id}`, { headers, data: { fields: {
    name: str('Paws Test Grooming'), category: str('groomer'), about: str('Gentle grooms.'), phone: str('512-555-0142'),
    addressLine: str('1 Test Street'), city: str('Austin'), state: str('TX'), timeZone: str('America/Chicago'), status: str(status),
    services: list(service('svc-hidden-id', 'Full groom', true), service('svc-old', 'Retired service', false)),
    team: list(map({ id: str('t1'), name: str('Teammate Zed'), active: bool(true) })),
    hours: list({ nullValue: null }, day, day, day, day, day, day),
  } } });
  expect(business.ok()).toBeTruthy();
  const pointer = await request.patch(`${FS}/businessManagers/e2emanager`, { headers, data: { fields: { businessId: str(id), createdAtMs: int(0) } } });
  expect(pointer.ok()).toBeTruthy();
}

test.afterAll(async ({ request }) => {
  for (const path of ['businesses/e2elive', 'businesses/e2epending', 'businessManagers/e2emanager']) {
    await request.delete(`${FS}/${path}`, { headers });
  }
});

test('a live business has a public page; a pending one does not', async ({ page, request }) => {
  await seedBusiness(request, 'e2elive', 'live');
  await seedBusiness(request, 'e2epending', 'pending');

  await page.goto('/b/e2elive');
  await expect(page.getByRole('heading', { name: 'Paws Test Grooming' })).toBeVisible();
  await expect(page.getByText('from $75')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Book in GoDoggyDate' })).toBeVisible();
  // Only what the listing shows: no account, team or service ids, no retired services.
  const html = await page.content();
  for (const hidden of ['e2emanager', 'Teammate Zed', 'svc-hidden-id', 'Retired service']) expect(html).not.toContain(hidden);

  expect((await page.goto('/b/e2epending'))?.status()).toBe(404);
  expect(await page.content()).not.toContain('e2emanager');
});
