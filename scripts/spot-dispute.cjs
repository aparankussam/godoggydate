#!/usr/bin/env node
// Admin tool: settle a Sniff Spots howl dispute (spotDisputes/{id}).
//
//   --remove text   clears the howl, its edits and replies; the vote still counts
//   --remove all    deletes the whole entry, vote included, and corrects totals
//   --remove none   keeps everything and closes the dispute
//
// Dry run unless --apply. What the entry said is first copied to
// moderationLog/spotdispute_<id> (Admin-only). Build the functions first
// (cd firebase/functions && npm run build): the removal itself is the compiled
// lib/spotData.js, the same code the app's own delete uses.
//
// Usage:
//   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json \
//     node scripts/spot-dispute.cjs <disputeId> --remove text|all|none [--apply]
//
// The dispute id is in the ops alert.

const fs = require('node:fs');
const path = require('node:path');
const lib = require('./admin-lib.cjs');

const USAGE = 'Usage: node scripts/spot-dispute.cjs <disputeId> --remove text|all|none [--apply]';
const usage = (message) => {
  console.error(`${message}\n${USAGE}`);
  process.exit(1);
};

function parseArgs(argv) {
  const args = { id: null, remove: null, apply: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--apply') args.apply = true;
    else if (argv[i] === '--remove') args.remove = argv[++i];
    else if (!argv[i].startsWith('--') && args.id === null) args.id = argv[i];
    else usage(`Unknown argument ${argv[i]}.`);
  }
  if (!args.id || args.id.includes('/')) usage('Give the dispute id.');
  if (!['text', 'all', 'none'].includes(args.remove)) usage('--remove must be text, all or none.');
  return args;
}

async function main() {
  const { id, remove, apply } = parseArgs(process.argv.slice(2));
  const built = path.join(__dirname, '../firebase/functions/lib/spotData.js');
  if (!fs.existsSync(built)) usage('Build the functions first: cd firebase/functions && npm run build');
  const { clearSpotText, removeSpotVote } = require(built);
  const admin = lib.initAdmin();
  const db = admin.firestore();
  console.log(`Firebase project: ${lib.projectId()}${apply ? '' : '  (dry run)'}\n`);

  const disputeRef = db.doc(`spotDisputes/${id}`);
  const dispute = (await disputeRef.get()).data();
  if (!dispute) throw new Error(`spotDisputes/${id} doesn't exist.`);
  const voteRef = db.doc(`spotVotes/${dispute.voteId}`);
  const vote = (await voteRef.get()).data();
  const replies = vote ? (await voteRef.collection('replies').get()).docs.map((d) => d.data()) : [];

  console.log(`Dispute ${id} (${dispute.status})`);
  console.log(`  from:   ${dispute.name}, ${dispute.role}, ${dispute.email} (${dispute.uid})`);
  console.log(`  reason: ${dispute.reason}`);
  console.log(`Entry ${dispute.voteId}`);
  if (!vote) console.log('  already gone');
  else {
    console.log(`  by:     ${vote.dogName} (${vote.uid}), ${vote.vote}`);
    console.log(`  howl:   ${vote.howl || '(none)'}`);
    for (const edit of vote.edits) console.log(`  edit:   ${edit.text}`);
    for (const reply of replies) console.log(`  reply:  ${reply.dogName}: ${reply.text}`);
  }
  const plan = { text: 'clear the howl, edits and replies (the vote stays)', all: 'delete the whole entry and correct the totals', none: 'keep the entry' }[remove];
  console.log(`\nWill: ${plan}, and mark the dispute resolved.`);
  if (!apply) {
    console.log('\nDry run only. Re-run with --apply.');
    return;
  }

  const now = Date.now();
  await db.doc(`moderationLog/spotdispute_${id}`).set({
    kind: 'spot_dispute', disputeId: id, uid: vote?.uid ?? null, voteId: dispute.voteId, remove,
    entry: vote ?? null, replies, via: 'scripts/spot-dispute.cjs', createdAtMs: now,
  });
  if (remove === 'text') await clearSpotText(db, dispute.voteId);
  if (remove === 'all') await removeSpotVote(db, dispute.voteId);
  await disputeRef.update({ status: 'resolved', removed: remove, resolvedAtMs: now });
  console.log('\nDone.');
}

main().then(() => process.exit(0)).catch((error) => {
  console.error('Failed:', error.message || error);
  process.exit(1);
});
