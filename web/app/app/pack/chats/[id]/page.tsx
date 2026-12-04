'use client';
// web/app/app/pack/chats/[id]/page.tsx
// The private chat a pick opens between a post's author and who they picked.
// Free for everyone (no entitlement check); read-only once the post ends.
// Rules: shared/cityFeed.ts; sends go through lib/cityFeed.ts.
// /app/pack/chats/[id]. Mirrors mobile/app/pack/chats/[id].tsx.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ChatBubble from '../../../../../components/ChatBubble';
import ConfirmDialog from '../../../../../components/neighbarkhood/ConfirmDialog';
import { BUTTON } from '../../../../../components/neighbarkhood/PostCard';
import ReportProfileMenu from '../../../../../components/ReportProfileMenu';
import SignInGate from '../../../../../components/SignInGate';
import { Icon } from '../../../../../components/icons';
import { getFirebase } from '../../../../../shared/utils/firebase';
import { onAuthStateChanged } from '../../../../../lib/auth';
import type { User } from '../../../../../lib/auth';
import {
  emitPostChanged, loadPost, markChatTipSeen, onTabVisible, readChatTipSeen, sendCityChat, subscribeChat,
  subscribeChatMessages, trackTargetSeen, updateCityPost,
} from '../../../../../lib/cityFeed';
import { BLOCKS_CHANGED_EVENT, getBlockedUserIds } from '../../../../../lib/blocks';
import { packDayErrorMessage } from '../../../../../lib/packDay';
import {
  CHAT_TIP, chatClosedLine, chatOther, CITY_FEED_LIMITS, ENDINGS, isChatOpen, pickEnding, POST_TEMPLATES, shorten,
} from '../../../../../../shared/cityFeed';
import type { ChatMessage, CityChat, EndingAction } from '../../../../../../shared/cityFeed';
import { formatMessageTime } from '../../../../../../shared/playdates';

const SECONDARY = 'btn-secondary min-h-[44px] disabled:cursor-default disabled:opacity-50';

function Spinner() {
  return (
    <div className="flex flex-1 items-center justify-center py-24">
      <span className="text-brown animate-spin motion-reduce:animate-none" role="status" aria-label="Loading"><Icon name="paw" size={36} /></span>
    </div>
  );
}

export default function CityChatPage({ params }: { params: { id: string } }) {
  const chatId = params.id;
  const router = useRouter();
  // undefined until auth answers.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const uid = user?.uid;
  // undefined while loading, null when the chat is gone.
  const [chat, setChat] = useState<CityChat | null | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [blocked, setBlocked] = useState<Set<string> | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [tip, setTip] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [ending, setEnding] = useState(false);
  const [confirming, setConfirming] = useState<EndingAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const sendingRef = useRef(false); // state alone lets a same-frame double tap through
  const endingRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  // Opening it clears its line in My Barks.
  useEffect(() => trackTargetSeen(chatId), [chatId]);

  // Another chat or member: nothing on screen carries over.
  useEffect(() => {
    setChat(undefined);
    setMessages(null);
    setBlocked(null);
    setText('');
    setError(null);
    setConfirming(null);
  }, [uid, chatId]);

  useEffect(() => onTabVisible(() => { setNow(Date.now()); setVersion((v) => v + 1); }), []);

  // A block, or its Undo: hide the chat until the set is read again.
  useEffect(() => {
    const onBlocks = () => { setBlocked(null); setVersion((v) => v + 1); };
    window.addEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, onBlocks);
  }, []);

  useEffect(() => {
    if (!uid) return undefined;
    let active = true;
    setFailed(false);
    const fail = (failure: unknown) => { console.warn('Failed to load chat:', failure); setFailed(true); };
    void getBlockedUserIds(uid).then((ids) => { if (active) setBlocked(ids); });
    const offChat = subscribeChat(chatId, setChat, fail);
    const offMessages = subscribeChatMessages(chatId, setMessages, fail);
    return () => { active = false; offChat(); offMessages(); };
  }, [uid, chatId, version]);

  useEffect(() => {
    let active = true;
    void readChatTipSeen(chatId).then((seen) => { if (active) setTip(!seen); });
    return () => { active = false; };
  }, [chatId]);

  // A refused send's message has no use once the chat closes.
  useEffect(() => setError(null), [chat?.endedAtMs]);

  // So an open chat turns read-only when it expires on screen.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const other = chat && uid ? chatOther(chat, uid) : null;
  const gone = chat === null || !!(other && blocked?.has(other.uid));
  // Name them only once the blocked set says it's safe to.
  const shown = !gone && blocked ? other : null;
  const ready = !!(chat && messages && blocked && uid) && !gone && !failed;

  // Scrolls the list itself: scrollIntoView would move the page too.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, ready]);

  async function send() {
    const draft = text;
    if (!draft.trim() || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    const failure = await sendCityChat(chatId, draft);
    sendingRef.current = false;
    setSending(false);
    if (failure) {
      setError(failure);
      if (uid) void getBlockedUserIds(uid).then(setBlocked); // the refusal may be a new block
    } else {
      setText((current) => (current === draft ? '' : current)); // keep anything typed meanwhile
    }
  }

  async function end(postId: string, action: EndingAction) {
    if (endingRef.current) return;
    endingRef.current = true;
    setEnding(true);
    setError(null);
    try {
      await updateCityPost(postId, action, chatId);
    } catch (failure) {
      setError(packDayErrorMessage(failure, 'That didn’t go through. Please try again.'));
    }
    // Either way the post may have changed.
    const fresh = await loadPost(postId).catch(() => undefined);
    if (fresh !== undefined) emitPostChanged(postId, fresh);
    endingRef.current = false;
    setEnding(false);
  }

  if (user === undefined) return <Spinner />;
  if (!user) return <SignInGate title="Sign in to open this chat" />;

  let body;
  if (gone) {
    body = (
      <Gate heading="This chat is gone.">
        <Link href="/app/pack?view=feed&filter=mine&tab=private" className={`${SECONDARY} inline-flex items-center`}>Back</Link>
      </Gate>
    );
  } else if (failed) {
    body = (
      <Gate heading="We couldn’t load this chat">
        <button type="button" className={SECONDARY} onClick={() => setVersion((v) => v + 1)}>Try again</button>
      </Gate>
    );
  } else if (!ready) {
    body = <Spinner />;
  } else {
    const open = isChatOpen(chat!, now);
    const success = pickEnding(chat!.template);
    const label = POST_TEMPLATES[chat!.template]?.label ?? 'Post';
    body = (
      <>
        <div className="space-y-2 px-4 pb-2">
          <Link href={`/app/pack/post/${chat!.postId}`} className="flex min-h-[44px] items-center break-words text-[14px] font-black text-brown underline">
            {label}: {shorten(chat!.postText, 60)}
          </Link>
          {open && uid === chat!.posterUid && success && (
            <div className="flex flex-wrap gap-2">
              {([success, 'close'] as const).map((action) => (
                <button key={action} type="button" className={BUTTON} disabled={ending} onClick={() => setConfirming(action)}>
                  {ENDINGS[action].label}
                </button>
              ))}
            </div>
          )}
          {tip && (
            <div className="card space-y-2 bg-note p-4">
              <p className="text-[15px] font-extrabold text-brown">{CHAT_TIP}</p>
              <button type="button" className={BUTTON} onClick={() => { markChatTipSeen(chatId); setTip(false); }}>Got it</button>
            </div>
          )}
        </div>
        {/* Focusable so the keyboard can scroll it. */}
        <div ref={listRef} role="log" aria-live="polite" aria-label="Messages" tabIndex={0} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
          {messages!.length === 0 && <p className="text-center text-[15px] font-extrabold text-brown-mid">Say hi and sort out the details here.</p>}
          {messages!.map((m) => {
            const mine = m.uid === uid;
            return (
              <div key={m.id} className="flex flex-col">
                <span className="sr-only">{mine ? 'You' : m.dogName}: </span>
                <ChatBubble text={m.text} fromMe={mine} time={formatMessageTime(m.createdAtMs, now)} />
              </div>
            );
          })}
        </div>
        <div className="space-y-2 border-t-[2.5px] border-brown bg-cream px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {error && <p role="alert" className="text-[14px] font-black text-red-600">{error}</p>}
          {open ? (
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={CITY_FEED_LIMITS.maxChatTextLength}
                rows={2}
                placeholder="Write a message"
                aria-label="Write a message"
                className="block w-full rounded-xl border-2 border-brown bg-cream px-3 py-2.5 text-[16px] font-bold text-brown placeholder:text-brown-mid"
              />
              <div className="flex items-center justify-between gap-2">
                <p aria-live="polite" className="text-[13px] font-bold text-brown-mid">{text.length}/{CITY_FEED_LIMITS.maxChatTextLength}</p>
                <button type="submit" className={SECONDARY} disabled={sending || !text.trim()}>{sending ? 'Sending…' : 'Send'}</button>
              </div>
            </form>
          ) : (
            <>
              <p className="card p-4 text-[15px] font-extrabold text-brown">{chatClosedLine(chat!, uid!, now)}</p>
              <p className="text-center text-[13px] font-bold text-brown-mid">Chats are removed 7 days after the pick.</p>
            </>
          )}
        </div>
      </>
    );
  }

  return (
    // The whole screen, like a match thread: AppLayoutShell drops the tab bar here.
    <div className="flex h-screen h-dvh flex-col bg-sky bg-gingham">
      <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col">
        <header className="flex min-h-[56px] items-center gap-2 px-4 py-1.5">
          <Link
            href="/app/pack?view=feed&filter=mine&tab=private"
            aria-label="Back to My Barks"
            className="flex h-11 w-11 flex-none items-center justify-center rounded-full border-2 border-brown bg-cream text-brown shadow-[0_3px_0_rgba(42,31,74,0.28)]"
          >
            <Icon name="chevron-left" size={24} />
          </Link>
          <h1 className="min-w-0 flex-1 truncate font-display text-[26px] leading-tight text-brown">{shown?.dogName ?? 'Private chat'}</h1>
          {chat && shown && (
            <ReportProfileMenu
              variant="dots"
              targetUserId={shown.uid}
              targetName={`${shown.dogName}’s human`}
              postId={chat.postId}
              chatId={chat.id}
              onBlocked={() => router.push('/app/pack?view=feed&filter=mine&tab=private')}
            />
          )}
        </header>
        {body}
      </div>
      {confirming && chat && (
        <ConfirmDialog
          title={ENDINGS[confirming].title}
          body={ENDINGS[confirming].body}
          confirm={ENDINGS[confirming].confirm}
          onClose={() => setConfirming(null)}
          onConfirm={() => void end(chat.postId, confirming)}
        />
      )}
    </div>
  );
}

function Gate({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 py-16 text-center text-brown">
      <Icon name="paw" size={40} />
      <h2 className="font-display text-3xl">{heading}</h2>
      {children}
    </div>
  );
}
