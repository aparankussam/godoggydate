// The private chat a pick opens between a post's author and who they picked.
// Free for everyone (no entitlement check); read-only once the post ends.
// Rules: shared/cityFeed.ts; sends go through lib/cityFeed.ts. /pack/chats/[id]

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text,
  TextInput, View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { colors, fonts } from '../../../constants/theme';
import { BackHeader, Gingham, Glyph, Heading, InkLink, PaperButton, PinkButton, Slip, type } from '../../../components/pack/kit';
import ChatBubble from '../../../components/chat/ChatBubble';
import { confirmEnding } from '../../../components/neighbarkhood/PostCard';
import { useSession } from '../../../lib/session';
import {
  emitPostChanged, loadPost, markChatTipSeen, readChatTipSeen, sendCityChat, subscribeChat, subscribeChatMessages,
  updateCityPost,
  markTargetSeen,
} from '../../../lib/cityFeed';
import { getBlockedUserIds } from '../../../lib/blocks';
import { openReportSheet } from '../../../lib/reports';
import { packDayErrorMessage } from '../../../lib/packDay';
import { formatMessageTime } from '../../../lib/playdates';
import {
  CHAT_TIP, chatClosedLine, chatOther, CITY_FEED_LIMITS, ENDINGS, isChatOpen, pickEnding, POST_TEMPLATES, shorten,
} from '../../../../shared/cityFeed';
import type { ChatMessage, CityChat, EndingAction } from '../../../../shared/cityFeed';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/pack?view=feed&filter=mine&tab=private');
}

export default function CityChatScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const chatId = (Array.isArray(params.id) ? params.id[0] : params.id) ?? '';
  const { user, loading: sessionLoading } = useSession();
  const uid = user?.uid;

  // undefined while loading, null when the chat is gone.
  const [chat, setChat] = useState<CityChat | null | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [blocked, setBlocked] = useState<Set<string> | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [tip, setTip] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [ending, setEnding] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const sendingRef = useRef(false); // state alone lets a same-frame double tap through
  const endingRef = useRef(false);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const [typing, setTyping] = useState(false);
  const toEnd = () => listRef.current?.scrollToEnd({ animated: false });

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const refreshBlocked = useCallback(() => {
    if (uid) void getBlockedUserIds(uid).then(setBlocked);
  }, [uid]);

  useFocusEffect(useCallback(() => { refreshBlocked(); }, [refreshBlocked]));

  // Read on arrival and again on leaving, so a message that lands meanwhile is read too.
  useFocusEffect(useCallback(() => {
    markTargetSeen(chatId);
    return () => markTargetSeen(chatId);
  }, [chatId]));

  useEffect(() => {
    if (!uid) return undefined;
    setFailed(false);
    const fail = (error: unknown) => { console.warn('Failed to load chat:', error); setFailed(true); };
    const offChat = subscribeChat(chatId, setChat, fail);
    const offMessages = subscribeChatMessages(chatId, setMessages, fail);
    return () => { offChat(); offMessages(); };
  }, [uid, chatId, retry]);

  useEffect(() => {
    let active = true;
    void readChatTipSeen(chatId).then((seen) => { if (active) setTip(!seen); });
    return () => { active = false; };
  }, [chatId]);

  // So an open chat turns read-only when it expires on screen.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  async function send() {
    const draft = text;
    if (!draft.trim() || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    const error = await sendCityChat(chatId, draft);
    sendingRef.current = false;
    setSending(false);
    if (error) {
      Alert.alert('Message not sent', error);
      refreshBlocked(); // the refusal may be a new block
    } else {
      setText((current) => (current === draft ? '' : current)); // keep anything typed meanwhile
    }
  }

  async function end(postId: string, action: EndingAction) {
    if (endingRef.current) return;
    endingRef.current = true;
    setEnding(true);
    try {
      await updateCityPost(postId, action, chatId);
    } catch (error) {
      Alert.alert('That didn’t go through', packDayErrorMessage(error, 'Please try again.'));
    }
    // Either way the post may have changed.
    const fresh = await loadPost(postId).catch(() => undefined);
    if (fresh !== undefined) emitPostChanged(postId, fresh);
    endingRef.current = false;
    setEnding(false);
  }

  const other = chat && uid ? chatOther(chat, uid) : null;
  const gone = chat === null || !!(other && blocked?.has(other.uid));
  // Name them only once the blocked set says it's safe to.
  const shown = !gone && blocked ? other : null;

  let body: ReactNode;
  if (!sessionLoading && !uid) {
    body = <Gate heading="Sign in to open this chat"><PinkButton label="Sign in or sign up" onPress={() => router.replace('/welcome')} /></Gate>;
  } else if (gone) {
    body = <Gate heading="This chat is gone."><PaperButton label="Back" onPress={goBack} /></Gate>;
  } else if (failed) {
    body = <Gate heading="We couldn’t load this chat"><PaperButton label="Try again" icon="refresh" onPress={() => setRetry((n) => n + 1)} /></Gate>;
  } else if (!chat || !messages || !blocked || !uid) {
    body = <View style={styles.center}><ActivityIndicator color={colors.ink} size="large" /></View>;
  } else {
    const open = isChatOpen(chat, now);
    const success = pickEnding(chat.template);
    const label = POST_TEMPLATES[chat.template]?.label ?? 'Post';
    body = (
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Hidden while typing: on a small phone it leaves the messages no room above the keyboard. */}
        <View style={[styles.top, typing && styles.hidden]}>
          <InkLink
            label={`${label}: ${shorten(chat.postText, 60)}`}
            onPress={() => router.push({ pathname: '/pack/post/[id]', params: { id: chat.postId } })}
          />
          {open && uid === chat.posterUid && success && (
            <View style={styles.endings}>
              {([success, 'close'] as const).map((action) => (
                <PaperButton
                  key={action} small label={ENDINGS[action].label} disabled={ending}
                  onPress={() => confirmEnding(action, () => void end(chat.postId, action))}
                />
              ))}
            </View>
          )}
          {tip && (
            <Slip tone="amber">
              <Text style={type.body}>{CHAT_TIP}</Text>
              <PaperButton small label="Got it" onPress={() => { markChatTipSeen(chatId); setTip(false); }} style={styles.tipButton} />
            </Slip>
          )}
        </View>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          onContentSizeChange={toEnd}
          onLayout={toEnd}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={<Text style={[type.body, styles.centerText]}>Say hi and sort out the details here.</Text>}
          renderItem={({ item }) => {
            const mine = item.uid === uid;
            const time = formatMessageTime(item.createdAtMs, now);
            return (
              <View accessible accessibilityLabel={`${mine ? 'You' : item.dogName}: ${item.text}, ${time}`}>
                <ChatBubble text={item.text} fromMe={mine} time={time} />
              </View>
            );
          }}
        />
        {open ? (
          <View style={styles.composer}>
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={setText}
              placeholder="Write a message"
              placeholderTextColor={colors.brownLight}
              multiline
              maxLength={CITY_FEED_LIMITS.maxChatTextLength}
              accessibilityLabel="Write a message"
            />
            <View style={styles.sendRow}>
              <Text style={type.small}>{text.length}/{CITY_FEED_LIMITS.maxChatTextLength}</Text>
              <PaperButton small label="Send" busy={sending} disabled={!text.trim()} onPress={() => void send()} />
            </View>
          </View>
        ) : (
          <View style={styles.composer}>
            <Slip><Text style={type.body}>{chatClosedLine(chat, uid, now)}</Text></Slip>
            <Text style={[type.small, styles.centerText]}>Chats are removed 7 days after the pick.</Text>
          </View>
        )}
      </KeyboardAvoidingView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Gingham />
      <BackHeader
        title={shown?.dogName ?? 'Private chat'}
        onBack={goBack}
        right={chat && shown && uid ? (
          <Pressable
            onPress={() => openReportSheet(
              { reporterId: uid, targetUserId: shown.uid, source: 'cityfeed', postId: chat.postId, chatId: chat.id },
              { name: `${shown.dogName}’s human`, onBlocked: goBack },
            )}
            accessibilityRole="button"
            accessibilityLabel={`Report or block ${shown.dogName}’s human`}
            style={({ pressed }) => [styles.flag, pressed && styles.pressed]}
          >
            <Glyph name="flag" size={22} />
          </Pressable>
        ) : undefined}
      />
      {body}
    </SafeAreaView>
  );
}

function Gate({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <View style={styles.center}>
      <Glyph name="paw" size={40} />
      <Heading size={24} style={styles.centerText}>{heading}</Heading>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.sky },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  centerText: { textAlign: 'center' },
  top: { paddingHorizontal: 16, gap: 8 },
  endings: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hidden: { display: 'none' },
  tipButton: { alignSelf: 'flex-start', marginTop: 10 },
  list: { paddingHorizontal: 16, paddingVertical: 12, flexGrow: 1 },
  composer: { backgroundColor: colors.paper, borderTopWidth: 2.5, borderColor: colors.ink, padding: 12, gap: 8 },
  input: { minHeight: 46, maxHeight: 120, borderWidth: 2, borderColor: colors.ink, borderRadius: 23, paddingHorizontal: 16, paddingVertical: 11, fontFamily: fonts.bold, fontSize: 15, color: colors.ink, backgroundColor: '#FFFDF6' },
  sendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  flag: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.85 },
});
