// Test-only preload for the functions emulator: sends the functions' Stripe API
// calls to a stub on 127.0.0.1:$STRIPE_STUB_PORT (memberNumber.test.mjs runs it),
// so webhook tests need no real key and never reach api.stripe.com.
const Module = require('node:module');

const port = process.env.STRIPE_STUB_PORT;
const load = Module._load;
if (port) {
  Module._load = function (request, ...rest) {
    const loaded = load.call(this, request, ...rest);
    if (request !== 'stripe') return loaded;
    function StubbedStripe(key, config) {
      return new loaded(key, { ...config, host: '127.0.0.1', port, protocol: 'http' });
    }
    return Object.assign(StubbedStripe, loaded, { default: StubbedStripe });
  };
}
