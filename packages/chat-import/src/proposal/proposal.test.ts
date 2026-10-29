import type { ProposalChannel } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { ephemeralHint } from "./deterministic.ts";
import { exportNewestMessageMs, isChannelStillLive } from "./liveness.ts";
import { cleanName, normalizeEmoji, truncate } from "./text.ts";

const DAY_MS = 86_400_000;

const NEWEST_MS = Date.parse("2026-09-20T00:00:00Z");

const channel = (sourceChannelId: string, newestMessageAtMs: number | null): ProposalChannel => ({
  sourceChannelId,
  name: sourceChannelId,
  topic: "",
  purpose: "",
  memberCount: 5,
  activeDaysInWindow: null,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSourceIds: [],
  sourceCreatedAtMs: null,
  newestMessageAtMs,
});

describe("ephemeralHint", () => {
  it.each([
    ["incident-2026-03-12-payments", "incident"],
    ["INC_api", "incident"],
    ["sev1-db", "sev1"],
    ["sev-db", "sev"],
    ["outage-eu", "outage"],
    ["war-room-launch", "war-room"],
    ["warroom_x", "warroom"],
    ["postmortem-api", "postmortem"],
    ["launch-v2", "launch"],
    ["proj-atlas", "proj"],
    ["project_atlas", "project"],
    ["rfc-042", "rfc"],
  ])("reads %s as %s", (name, token) => {
    expect(ephemeralHint({ name })).toEqual(Option.some(token));
  });

  it.each(["incidents", "old-project", "launchpad", "rfcs-q3", "eng-incident-x", "sev"])(
    "does not hint %s",
    (name) => {
      expect(ephemeralHint({ name })).toEqual(Option.none());
    },
  );
});

describe("liveness", () => {
  it("reads the export's newest message across channels", () => {
    expect(
      exportNewestMessageMs([
        channel("C1", NEWEST_MS - DAY_MS),
        channel("C2", null),
        channel("C3", NEWEST_MS),
      ]),
    ).toEqual(Option.some(NEWEST_MS));
    expect(exportNewestMessageMs([channel("C1", null)])).toEqual(Option.none());
  });

  it("keeps a channel live only while it is unarchived and recently active", () => {
    const live = (fields: { isArchived: boolean; newestMessageAtMs: number | null }) =>
      isChannelStillLive({ ...fields, exportNewestMs: NEWEST_MS });

    expect(live({ isArchived: false, newestMessageAtMs: NEWEST_MS - DAY_MS })).toBe(true);
    expect(live({ isArchived: true, newestMessageAtMs: NEWEST_MS })).toBe(false);
    expect(live({ isArchived: false, newestMessageAtMs: NEWEST_MS - 30 * DAY_MS })).toBe(false);
    expect(live({ isArchived: false, newestMessageAtMs: null })).toBe(false);
  });
});

describe("text", () => {
  it("accepts only single pictographic emoji", () => {
    expect(normalizeEmoji(" 🛠️ ")).toBe("🛠️");
    expect(normalizeEmoji("\u{1F6E0}")).toBe("\u{1F6E0}\uFE0F");
    expect(normalizeEmoji("👩‍💻")).toBe("👩‍💻");
    expect(normalizeEmoji("A")).toBe("💬");
    expect(normalizeEmoji("🚀🚀")).toBe("💬");
    expect(normalizeEmoji("")).toBe("💬");
  });

  it("cleans names and truncates by code point", () => {
    expect(cleanName("##  Platform   team ")).toBe("Platform team");
    expect(Array.from(cleanName("x".repeat(80)))).toHaveLength(60);
    expect(truncate("🚀🚀🚀", 2)).toBe("🚀🚀");
  });
});
