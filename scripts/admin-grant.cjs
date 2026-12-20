#!/usr/bin/env node
// Admin tool: make someone a GoDoggyDate founder (who reviews business sign-ups
// and sees /admin), or take that away. Writes admins/{uid} { grantedAtMs }, or
// deletes it with --revoke. Founders are the only ones in `admins`; no client
// can write it (firestore.rules).
//
// Usage (dry run is the default and changes nothing):
//   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json \
//     node scripts/admin-grant.cjs --email=you@example.com
//   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json \
//     node scripts/admin-grant.cjs --email=you@example.com --confirm
//   ... --email=you@example.com --revoke --confirm
// Give --uid or --email, not both. --revoke with --uid also works after the
// person's Firebase Auth account was deleted, so a stale founder can be removed.

const lib = require('./admin-lib.cjs');

const USAGE = 'Usage: node scripts/admin-grant.cjs (--email=<email> | --uid=<uid>) [--revoke] [--dry-run | --confirm]';

async function main() {
  const args = lib.parseArgs(process.argv.slice(2), { usage: USAGE, extraFlags: ['--revoke'] });
  const revoke = args.flags['--revoke'] === true;
  // parseArgs lets --uid win silently when both are given; a founder grant must not guess which one was meant.
  if (args.uid && args.email) lib.fail(`Use either --uid or --email, not both.\n${USAGE}`);

  const admin = lib.initAdmin();
  const db = admin.firestore();

  console.log(`Firebase project: ${lib.projectId()}${args.confirm ? '' : '  (dry run)'}`);
  let target;
  try {
    target = await lib.resolveTarget(admin.auth(), args);
  } catch (error) {
    if (error && error.code === 'auth/user-not-found') throw new Error('No Firebase Auth user has that email.');
    throw error;
  }
  const { uid, user } = target;
  if (!user && !revoke) throw new Error(`No Firebase Auth user ${uid}.`);
  console.log(`Target user: ${uid} (${user ? user.email || 'no email' : 'no Auth user any more'})`);

  const ref = db.doc(`admins/${uid}`);
  const exists = (await ref.get()).exists;
  console.log(`\nWill: ${revoke ? `delete ${ref.path}` : `write ${ref.path}`} (${exists ? 'is a founder now' : 'is not a founder now'})`);
  if (!args.confirm) {
    console.log('\nDry run: nothing was changed. Add --confirm to apply.');
    return;
  }
  if (revoke) await ref.delete();
  else await ref.set({ grantedAtMs: Date.now() });
  console.log(`\nDone: ${uid} is ${revoke ? 'no longer' : 'now'} a founder.`);
}

main().then(() => process.exit(0), (error) => {
  console.error(`\nFailed: ${error.message}`);
  process.exit(1);
});
