/**
 * Pure sliding-window counter used by SecurityState DCR limits.
 * Window resets when `now - windowStart >= windowMs`.
 */
export type RateBucketState = {
  windowStart: number;
  count: number;
};

export type RateBumpResult =
  | { allowed: true; bucket: RateBucketState }
  | { allowed: false; bucket: RateBucketState };

export function bumpRateBucket(
  current: RateBucketState | undefined,
  now: number,
  windowMs: number,
  limit: number,
): RateBumpResult {
  let windowStart = current?.windowStart ?? now;
  let count = current?.count ?? 0;
  if (now - windowStart >= windowMs) {
    windowStart = now;
    count = 0;
  }
  if (count >= limit) {
    return { allowed: false, bucket: { windowStart, count } };
  }
  count += 1;
  return { allowed: true, bucket: { windowStart, count } };
}
