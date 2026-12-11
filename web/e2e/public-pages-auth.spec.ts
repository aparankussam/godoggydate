import { expect, test, type Page } from '@playwright/test';

// Guards the "signed-in member looks logged out on public pages" bug at runtime.
// The user is made in the Auth emulator only (demo-godoggydate), never a real account.
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key';
const email = `e2e-${Date.now()}@example.com`;
const password = 'e2e-emulator-pass';

const PUBLIC = [
  { path: '/', out: 'Sign in' },
  { path: '/barkle', out: 'Sign up free' },
  { path: '/quiz', out: 'Sign up free' },
  { path: '/excuse', out: 'Sign up free' },
];

const FS = 'http://127.0.0.1:8080/v1/projects/demo-godoggydate/databases/(default)/documents';
const str = (stringValue: string) => ({ stringValue });
const list = (...v: string[]) => ({ arrayValue: { values: v.map(str) } });
const num = (doubleValue: number) => ({ doubleValue });

test.beforeAll(async ({ request }) => {
  const res = await request.post(AUTH, { data: { email, password, returnSecureToken: true } });
  expect(res.ok()).toBeTruthy();
  const { localId: uid } = await res.json();
  // Without a complete dog profile /app shows the setup form, not the signed-in home.
  // "Bearer owner" is the emulator's rules bypass; it works nowhere else.
  const headers = { Authorization: 'Bearer owner' };
  const place = { location: str('Austin, TX'), city: str('Austin'), state: str('TX'), lat: num(30.27), lng: num(-97.74) };
  const dog = await request.patch(`${FS}/dogs/${uid}`, { headers, data: { fields: {
    name: str('E2E'), breed: str('Corgi'), sex: str('M'), size: str('M'), age: str('adult'), energyLevel: num(50),
    photos: list('http://127.0.0.1:9199/p1.jpg', 'http://127.0.0.1:9199/p2.jpg', 'http://127.0.0.1:9199/p3.jpg'),
    temperament: list('Friendly 😊'), playStyles: list('explorer 👃'), ownerId: str(uid), ...place,
  } } });
  expect(dog.ok()).toBeTruthy();
  const priv = await request.patch(`${FS}/users/${uid}/private/dogProfile`, { headers, data: { fields: { ...place, zip: str('78701') } } });
  expect(priv.ok()).toBeTruthy();
});

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

// The page chrome label, ignoring body copy that may also say "Sign in".
const header = (page: Page, label: string) =>
  page.getByRole('link', { name: label, exact: true }).or(page.getByRole('button', { name: label, exact: true })).first();

async function signIn(page: Page) {
  await page.goto('/app');
  await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
  await page.getByRole('checkbox').check();
  await page.getByLabel('Test email').fill(email);
  await page.getByLabel('Test password').fill(password);
  await page.getByRole('button', { name: 'Sign in as test member' }).click();
}

test.describe('signed out', () => {
  for (const { path, out } of PUBLIC) {
    test(`${path} shows "${out}" and no console errors`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto(path);
      await expect(header(page, out)).toBeVisible();
      await expect(header(page, 'Open app')).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }
});

test.describe('signed in', () => {
  test('public pages show "Open app", /app loads, sign out resets', async ({ page }) => {
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toHaveCount(0);
    await expect(page).toHaveURL(/\/app/);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible(); // signed-in home, not the setup form

    for (const { path } of PUBLIC) {
      await page.goto(path);
      await expect(header(page, 'Open app')).toBeVisible();
    }

    await page.goto('/app');
    await page.getByRole('button', { name: 'Not now' }).click(); // first-run tour overlay
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.goto('/barkle');
    await expect(header(page, 'Sign up free')).toBeVisible();
    await expect(header(page, 'Open app')).toHaveCount(0);
  });
});
