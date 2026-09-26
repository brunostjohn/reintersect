import { Duration, Match, Option } from "effect";

export const WEB_PAGE_STALE_AFTER = Duration.days(7);
export const WEB_PAGE_RETRY_FAILED_AFTER = Duration.hours(1);
export const WEB_PAGE_MAX_ATTEMPTS = 4;
export const WEB_FAVICON_STALE_AFTER = Duration.days(30);
export const WEB_PAGE_GONE_CONFIRMATIONS = 2;
export const WEB_PAGE_TERMINAL_FAILURES: ReadonlyArray<string> = ["blocked", "invalid"];

export interface WebPageFreshnessRow {
  readonly status: "Pending" | "Ready" | "Failed";
  readonly failure: string | null;
  readonly fetchedAt: Date | null;
  readonly attempts: number;
}

interface FetchedWithinOptions {
  readonly fetchedAt: Date | null;
  readonly now: Date;
  readonly within: Duration.Duration;
}

const fetchedWithin = ({ fetchedAt, now, within }: FetchedWithinOptions) =>
  Option.match(Option.fromNullable(fetchedAt), {
    onNone: () => false,
    onSome: (at) => now.getTime() - at.getTime() <= Duration.toMillis(within),
  });

const failedFreshness = (row: WebPageFreshnessRow, now: Date) => {
  if (row.failure !== null && WEB_PAGE_TERMINAL_FAILURES.includes(row.failure))
    return "terminal" as const;
  if (row.attempts >= WEB_PAGE_MAX_ATTEMPTS) return "exhausted" as const;

  return fetchedWithin({ fetchedAt: row.fetchedAt, now, within: WEB_PAGE_RETRY_FAILED_AFTER })
    ? ("fresh" as const)
    : ("retryable" as const);
};

export const webPageFreshness = (row: WebPageFreshnessRow, now: Date) =>
  Match.value(row.status).pipe(
    Match.when("Pending", () => "stale" as const),
    Match.when("Ready", () =>
      fetchedWithin({ fetchedAt: row.fetchedAt, now, within: WEB_PAGE_STALE_AFTER })
        ? ("fresh" as const)
        : ("stale" as const),
    ),
    Match.when("Failed", () => failedFreshness(row, now)),
    Match.exhaustive,
  );

export type WebPageFreshness = ReturnType<typeof webPageFreshness>;

export const isWebPageGone = (row: WebPageFreshnessRow) =>
  row.status === "Failed" &&
  row.failure === "not_found" &&
  row.attempts >= WEB_PAGE_GONE_CONFIRMATIONS;
