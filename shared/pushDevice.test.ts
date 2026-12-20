// shared/pushDevice.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';

import { pushDeviceState } from './pushDevice.ts';

const d = { configured: true, ios: false, standalone: false, supported: true, permission: 'default' as const };
test('an iPhone in a Safari tab is sent to the home screen', () => assert.equal(pushDeviceState({ ...d, ios: true, supported: false }), 'add-to-home-screen'));
test('an iPhone home-screen app is asked', () => assert.equal(pushDeviceState({ ...d, ios: true, standalone: true }), 'ask'));
test('granted, denied, unsupported', () => {
  assert.equal(pushDeviceState({ ...d, permission: 'granted' }), 'on'); assert.equal(pushDeviceState({ ...d, permission: 'denied' }), 'blocked');
  assert.equal(pushDeviceState({ ...d, supported: false }), 'unsupported'); assert.equal(pushDeviceState({ ...d, configured: false }), 'unsupported');
});
