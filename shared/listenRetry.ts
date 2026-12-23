// A live Firestore listener that errors is finished: it never restarts itself. Right
// after the owner creates something, the server may not have it yet, so a rule that
// looks it up (sightings under a just-created alert) refuses the first try.
export function listenWithRetry(
  subscribe: (retry: () => void) => () => void,
  delayMs = 1500,
  maxRetries = 5,
): () => void {
  let stop: () => void = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retries = 0;
  let closed = false;
  const retry = () => {
    if (closed || retries >= maxRetries) return;
    retries += 1;
    timer = setTimeout(() => { stop = subscribe(retry); }, delayMs);
  };
  stop = subscribe(retry);
  return () => {
    closed = true;
    if (timer) clearTimeout(timer);
    stop();
  };
}
