import test from 'node:test';
import assert from 'node:assert/strict';

import { routeForNotification } from './pushRoutes.ts';

test('existing routes are unchanged', () => {
  assert.equal(routeForNotification({ type: 'packday', eventId: 'e1' }), '/pack/e1');
  assert.equal(routeForNotification({ type: 'reminder' }), '/(tabs)/profile');
  assert.equal(routeForNotification({ type: 'message', matchId: 'm 1' }), '/chat/m%201');
  assert.equal(routeForNotification({ type: 'cityPost' }), '/(tabs)/pack?view=feed');
  assert.equal(routeForNotification({ matchId: 'm2' }), '/chat/m2');
  assert.equal(routeForNotification(null), null);
});

test('a booking opens the business', () => {
  assert.equal(routeForNotification({ type: 'booking', businessId: 'b1' }), '/business/b1');
  assert.equal(routeForNotification({ type: 'booking', businessId: 'b1', dogId: 'd 1' }), '/business/b1?dog=d%201');
  assert.equal(routeForNotification({ type: 'booking' }), null);
});

test('business and founder notifications open the website, and only this site', () => {
  assert.equal(routeForNotification({ type: 'businessBooking', link: 'https://godoggydate.com/business/manage?tab=bookings' }), 'https://godoggydate.com/business/manage?tab=bookings');
  assert.equal(routeForNotification({ type: 'admin', link: 'https://godoggydate.com/admin' }), 'https://godoggydate.com/admin');
  assert.equal(routeForNotification({ type: 'admin', link: 'https://example.com/admin' }), null);
  assert.equal(routeForNotification({ type: 'admin', link: 'https://godoggydate.com.example.com/' }), null);
});
