/// <reference types="jest" />

import { m } from "@reintersect/copy/messages";
import { publicLinkTimeLabel } from "./publicLinkTime";

const NOW = new Date(2026, 9, 8, 15, 30).getTime();
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

const shared = (agoMs: number) =>
  publicLinkTimeLabel({ sharedAt: NOW - agoMs, snapshotAt: NOW - agoMs }, NOW);

const sharedTime = (time: string) => m.public_links_row_shared({ time });

it("reads like the web timestamp within the last day", () => {
  expect(shared(20_000)).toBe(sharedTime(m.common_time_just_now()));
  expect(shared(MINUTE_MS)).toBe(sharedTime(m.ui_timestamp_a_moment_ago()));
  expect(shared(5 * MINUTE_MS)).toBe(sharedTime(m.ui_timestamp_minutes_ago({ count: 5 })));
  expect(shared(HOUR_MS)).toBe(sharedTime(m.ui_timestamp_an_hour_ago()));
  expect(shared(23 * HOUR_MS)).toBe(sharedTime(m.ui_timestamp_hours_ago({ count: 23 })));
});

it("shows the date after a day, with the year only when it differs", () => {
  const sameYear = new Date(2026, 1, 3, 9).getTime();
  const lastYear = new Date(2025, 11, 30, 9).getTime();

  expect(publicLinkTimeLabel({ sharedAt: sameYear, snapshotAt: sameYear }, NOW)).toBe(
    sharedTime(
      new Date(sameYear).toLocaleDateString(undefined, { day: "numeric", month: "short" }),
    ),
  );
  expect(publicLinkTimeLabel({ sharedAt: lastYear, snapshotAt: lastYear }, NOW)).toBe(
    sharedTime(
      new Date(lastYear).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    ),
  );
});

it("says Updated once the link was rotated after it was first shared", () => {
  expect(
    publicLinkTimeLabel({ sharedAt: NOW - 3 * HOUR_MS, snapshotAt: NOW - 2 * HOUR_MS }, NOW),
  ).toBe(m.public_links_row_updated({ time: m.ui_timestamp_hours_ago({ count: 2 }) }));
});
