// web/lib/businessPending.ts
// Remembers which business a visitor came to book, so sign-up and the dog-profile
// step can drop them back on it. Dependency-free like packDayPending.ts: the
// public /b/[id] page imports this and must not drag in the Firebase client.

const PENDING_KEY = 'godoggydate.pendingBusiness';

export function setPendingBusiness(businessId: string): void {
  try {
    window.sessionStorage.setItem(PENDING_KEY, businessId);
  } catch { /* storage unavailable: they land on /app and can reopen the link */ }
}

export function takePendingBusiness(): string | null {
  try {
    const id = window.sessionStorage.getItem(PENDING_KEY);
    if (id) window.sessionStorage.removeItem(PENDING_KEY);
    return id && /^[A-Za-z0-9]{1,64}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
