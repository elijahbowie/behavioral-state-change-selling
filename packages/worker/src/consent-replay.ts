export type ConsentReplayLookup = () => Promise<string | null>;

export type ConsentReplayPollOptions = {
  /** Max KV lookup attempts after an immediate miss (default 20). */
  attempts?: number;
  /** Delay between attempts in ms (default 50). */
  intervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

/**
 * Double-submit Approve: first POST consumed the DO token but KV redirect may
 * not be visible yet. Poll lookup until found or attempts exhausted.
 */
export async function pollConsentReplayRedirect(
  lookup: ConsentReplayLookup,
  options: ConsentReplayPollOptions = {},
): Promise<string | null> {
  const attempts = options.attempts ?? 20;
  const intervalMs = options.intervalMs ?? 50;
  const sleep =
    options.sleep ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      }));

  let redirectTo = await lookup();
  for (let i = 0; i < attempts && !redirectTo; i += 1) {
    await sleep(intervalMs);
    redirectTo = await lookup();
  }
  return redirectTo;
}
