// mobile/lib/pushRoutes.ts
// Where a tapped notification should land. Pure (no Expo imports), so the test
// can run under plain node; lib/push.ts re-exports it.

function stringField(data: Record<string, unknown> | null | undefined, key: string): string {
  const value = data?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Where a tapped notification should land, from the payload the Cloud
 * Functions attach (firebase/functions/src/index.ts and packDay.ts):
 *   match, message          { matchId } -> the chat
 *   packday                 { eventId } -> the Pack Day event
 *   reminder, celebration   { dogId }   -> the Profile tab
 *   lost                    { alertId } -> the lost dog alert (firebase/functions/src/lostDog.ts)
 *   cityPost { postId }     -> that post; without an id, the Neighbarkhood view (cityFeed.ts)
 *   cityChat { chatId }     -> that private chat
 *   cityfeed                -> Pack Days tab (the daily digest, cityFeed.ts)
 *   place_ask { category }  -> Sniff Spots (askPlaceRec pushes, for old builds' requests)
 *   waitlist_neighbor       -> Discover (waitlist.ts)
 *   booking { businessId, dogId } -> the booking screen for that dog (firebase/functions/src/bookings.ts)
 *   businessBooking, admin { link } -> that page on godoggydate.com: the business's and founder's pages are website only
 * Payloads from before `type` existed carried only matchId.
 */
export function routeForNotification(data: Record<string, unknown> | null | undefined): string | null {
  const type = stringField(data, 'type');
  const matchId = stringField(data, 'matchId');
  const eventId = stringField(data, 'eventId');
  const alertId = stringField(data, 'alertId');
  const postId = stringField(data, 'postId');
  const chatId = stringField(data, 'chatId');

  switch (type) {
    case 'match':
    case 'message':
      return matchId ? `/chat/${encodeURIComponent(matchId)}` : '/(tabs)/matches';
    case 'packday':
      return eventId ? `/pack/${encodeURIComponent(eventId)}` : null;
    case 'lost':
      return alertId ? `/lost/${encodeURIComponent(alertId)}` : '/lost';
    case 'reminder':
    case 'celebration':
      return '/(tabs)/profile';
    case 'cityPost':
      return postId ? `/pack/post/${encodeURIComponent(postId)}` : '/(tabs)/pack?view=feed';
    case 'cityChat':
      return chatId ? `/pack/chats/${encodeURIComponent(chatId)}` : '/(tabs)/pack?view=feed&filter=mine&tab=private';
    case 'cityfeed':
      return '/(tabs)/pack';
    case 'place_ask':
      return '/(tabs)/pack?view=spots';
    case 'waitlist_neighbor':
      return '/(tabs)/discover';
    case 'booking': {
      const businessId = stringField(data, 'businessId');
      const dogId = stringField(data, 'dogId');
      return businessId ? `/business/${encodeURIComponent(businessId)}${dogId ? `?dog=${encodeURIComponent(dogId)}` : ''}` : null;
    }
    case 'businessBooking':
    case 'admin': {
      // Opened outside the app, so only ever this site.
      const link = stringField(data, 'link');
      return link.startsWith('https://godoggydate.com/') ? link : null;
    }
    default:
      return matchId ? `/chat/${encodeURIComponent(matchId)}` : null;
  }
}
