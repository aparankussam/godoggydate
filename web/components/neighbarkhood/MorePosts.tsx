// web/components/neighbarkhood/MorePosts.tsx
// The end of a paged post list. usePostPages watches it and loads the next page
// as it comes into view; the button stays for retry.

import type { RefObject } from 'react';

interface Props { end: RefObject<HTMLDivElement>; loading: boolean; failed: boolean; onMore: () => void }

export default function MorePosts({ end, loading, failed, onMore }: Props) {
  return (
    <div ref={end} className="flex flex-wrap items-center gap-2">
      {failed && <p role="alert" className="text-[15px] font-black text-brown">We couldn’t load more posts.</p>}
      <button type="button" className="chip min-h-[44px] px-4 disabled:opacity-50" disabled={loading} onClick={onMore}>
        {loading ? 'Loading…' : failed ? 'Try again' : 'Show more'}
      </button>
    </div>
  );
}
