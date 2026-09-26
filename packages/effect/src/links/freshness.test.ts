import { describe, expect, it } from "@effect/vitest";
import { Duration } from "effect";
import {
  WEB_FAVICON_STALE_AFTER,
  WEB_PAGE_MAX_ATTEMPTS,
  WEB_PAGE_RETRY_FAILED_AFTER,
  WEB_PAGE_STALE_AFTER,
  webPageFreshness,
} from "#links/freshness";

const NOW = new Date(Date.UTC(2026, 8, 15, 12, 0, 0));

const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

const hoursAgo = (hours: number) => minutesAgo(hours * 60);

const daysAgo = (days: number) => hoursAgo(days * 24);

describe("webPageFreshness", () => {
  it("asks for a crawl of a pending page", () => {
    expect(
      webPageFreshness({ status: "Pending", failure: null, fetchedAt: null, attempts: 0 }, NOW),
    ).toBe("stale");
  });

  it("reuses a ready page fetched six days ago", () => {
    expect(
      webPageFreshness({ status: "Ready", failure: null, fetchedAt: daysAgo(6), attempts: 1 }, NOW),
    ).toBe("fresh");
  });

  it("refreshes a ready page fetched eight days ago", () => {
    expect(
      webPageFreshness({ status: "Ready", failure: null, fetchedAt: daysAgo(8), attempts: 1 }, NOW),
    ).toBe("stale");
  });

  it("refreshes a ready page with no fetch time", () => {
    expect(
      webPageFreshness({ status: "Ready", failure: null, fetchedAt: null, attempts: 1 }, NOW),
    ).toBe("stale");
  });

  it.each(["blocked", "invalid"])("never retries a %s failure", (failure) => {
    expect(
      webPageFreshness({ status: "Failed", failure, fetchedAt: daysAgo(30), attempts: 1 }, NOW),
    ).toBe("terminal");
  });

  it("stops retrying once the attempts run out", () => {
    expect(
      webPageFreshness(
        {
          status: "Failed",
          failure: "timeout",
          fetchedAt: daysAgo(1),
          attempts: WEB_PAGE_MAX_ATTEMPTS,
        },
        NOW,
      ),
    ).toBe("exhausted");
  });

  it("holds a transient failure back for the first hour", () => {
    expect(
      webPageFreshness(
        { status: "Failed", failure: "timeout", fetchedAt: minutesAgo(30), attempts: 1 },
        NOW,
      ),
    ).toBe("fresh");
  });

  it.each(["timeout", "unreachable", "upstream_status", "not_found", "too_large", "unsupported"])(
    "retries a %s failure after an hour",
    (failure) => {
      expect(
        webPageFreshness({ status: "Failed", failure, fetchedAt: hoursAgo(2), attempts: 1 }, NOW),
      ).toBe("retryable");
    },
  );

  it("retries a failed page with no fetch time", () => {
    expect(
      webPageFreshness({ status: "Failed", failure: null, fetchedAt: null, attempts: 1 }, NOW),
    ).toBe("retryable");
  });

  it("keeps the configured windows", () => {
    expect(Duration.toMillis(WEB_PAGE_STALE_AFTER)).toBe(Duration.toMillis(Duration.days(7)));
    expect(Duration.toMillis(WEB_PAGE_RETRY_FAILED_AFTER)).toBe(
      Duration.toMillis(Duration.hours(1)),
    );
    expect(Duration.toMillis(WEB_FAVICON_STALE_AFTER)).toBe(Duration.toMillis(Duration.days(30)));
  });
});
