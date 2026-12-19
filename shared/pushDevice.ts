// shared/pushDevice.ts
// What a phone or browser can do about notifications, so the app can show the
// right prompt: turn on, ask, unblock, add to the home screen, or nothing.

export type PushDeviceState = 'on' | 'ask' | 'blocked' | 'add-to-home-screen' | 'unsupported';

export function pushDeviceState(d: { configured: boolean; ios: boolean; standalone: boolean; supported: boolean; permission: 'default' | 'granted' | 'denied' }): PushDeviceState {
  if (!d.configured) return 'unsupported';
  if (d.ios && !d.standalone) return 'add-to-home-screen';
  if (!d.supported) return 'unsupported';
  if (d.permission === 'granted') return 'on';
  if (d.permission === 'denied') return 'blocked';
  return 'ask';
}
