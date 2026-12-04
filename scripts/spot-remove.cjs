#!/usr/bin/env node
// Admin tool: take a business down from Sniff Spots (spots/{spotId}).
//
// Removes the spot and every vote on it with its replies and upvotes. Its Apple
// ids stay in spotAliases marked removed, so it can't be suggested again in that
// category. Dry run unless --apply. Everything is first copied to
// moderationLog/spotremove_<spotId> and its entries/ (Admin-only). Build the
// functions first (cd firebase/functions && npm run build): the removal itself
// is the compiled lib/spotData.js.
//
// Usage:
//   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json \
//     node scripts/spot-remove.cjs <spotId> [--apply]
//
// The spot id ends the business's page address: /app/places/<spotId>.

const fs = require('node:fs');
const path = require('node:path');
const lib = require('./admin-lib.cjs');

const USAGE = 'Usage: node scripts/spot-remove.cjs <spotId> [--apply]';
const usage = (message) => {
  console.error(`${message}\n${USAGE}`);
  process.exit(1);
};

function parseArgs(argv) {
  const apply = argv.includes('--apply');
  const [id, ...extra] = argv.filter((a) => a !== '--apply');
  if (!id || id.startsWith('--') || id.includes('/') || extra.length) usage('Give one spot id.');
  return { id, apply };
}

async function main() {
  const { id, apply } = parseArgs(process.argv.slice(2));
  const built = path.join(__dirname, '../firebase/functions/lib/spotData.js');
  if (!fs.existsSync(built)) usage('Build the functions first: cd firebase/functions && npm run build');
  const { removeSpot } = require(built);
  const admin = lib.initAdmin();
  const db = admin.firestore();
  console.log(`Firebase project: ${lib.projectId()}${apply ? '' : '  (dry run)'}\n`);

  const logRef = db.doc(`moderationLog/spotremove_${id}`);
  const spot = (await db.doc(`spots/${id}`).get()).data();
  const votes = (await db.collection('spotVotes').where('spotId', '==', id).get()).docs;
  if (!spot && !votes.length) {
    if (!(await logRef.get()).exists) throw new Error(`spots/${id} doesn't exist.`);
    console.log('Already removed.');
    return;
  }
  const entries = await Promise.all(votes.map(async (d) => {
    const [replies, upvotes] = await Promise.all(['replies', 'upvotes'].map(async (name) =>
      (await d.ref.collection(name).get()).docs.map((child) => child.data())));
    return { id: d.id, vote: d.data(), replies, upvotes };
  }));

  console.log(spot
    ? `Spot ${id}: ${spot.category}, ${spot.wags} wags, ${spot.growls} growls\n  Apple ids: ${spot.placeIds.join(', ')}`
    : `Spot ${id} is already gone; some of its votes are left.`);
  for (const { vote, replies, upvotes } of entries) {
    console.log(`  ${vote.vote} by ${vote.dogName} (${vote.uid}), ${replies.length} replies, ${upvotes.length} upvotes: ${vote.howl || '(no howl)'}`);
  }
  console.log(`\nWill: remove the business and ${entries.length} votes, and refuse new suggestions of it.`);
  if (!apply) {
    console.log('\nDry run only. Re-run with --apply.');
    return;
  }

  // Merged, so a second run after an interruption keeps what the first one copied.
  await logRef.set({ kind: 'spot_removal', spotId: id, ...(spot ? { spot } : {}), via: 'scripts/spot-remove.cjs', createdAtMs: Date.now() }, { merge: true });
  for (const { id: voteId, ...entry } of entries) await logRef.collection('entries').doc(voteId).set(entry);
  await removeSpot(db, id);
  console.log('\nDone.');
}

main().then(() => process.exit(0)).catch((error) => {
  console.error('Failed:', error.message || error);
  process.exit(1);
});
