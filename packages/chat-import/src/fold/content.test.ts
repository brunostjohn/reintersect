import { describe, expect, it } from "@effect/vitest";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { FOLD_QUIET_DAYS, isChannelStillLive } from "#proposal/liveness";
import { buildFoldedBody, foldedTitleText } from "./content.ts";

const DAY_MS = 86_400_000;

const EXPORT_NEWEST_MS = Date.parse("2026-09-20T00:00:00Z");

describe("isChannelStillLive", () => {
  it("is live only when unarchived and recently active", () => {
    const quietFor = (days: number) => EXPORT_NEWEST_MS - days * DAY_MS;

    expect(
      isChannelStillLive({
        isArchived: false,
        newestMessageAtMs: quietFor(1),
        exportNewestMs: EXPORT_NEWEST_MS,
      }),
    ).toBe(true);
    expect(
      isChannelStillLive({
        isArchived: false,
        newestMessageAtMs: quietFor(FOLD_QUIET_DAYS),
        exportNewestMs: EXPORT_NEWEST_MS,
      }),
    ).toBe(false);
    expect(
      isChannelStillLive({
        isArchived: true,
        newestMessageAtMs: quietFor(0),
        exportNewestMs: EXPORT_NEWEST_MS,
      }),
    ).toBe(false);
    expect(
      isChannelStillLive({
        isArchived: false,
        newestMessageAtMs: null,
        exportNewestMs: EXPORT_NEWEST_MS,
      }),
    ).toBe(false);
  });
});

describe("foldedTitleText", () => {
  it.each([
    ["incident-2026-03-12-payments", "Incident 2026-03-12 payments"],
    ["inc_api-latency", "Incident api latency"],
    ["sev1-db", "Sev1 db"],
    ["war-room-black-friday", "War room black friday"],
    ["proj-atlas", "Project atlas"],
    ["rfc-042-auth", "RFC 042 auth"],
    ["launch_v2", "Launch v2"],
    ["q3-offsite", "Q3 offsite"],
  ])("humanises %s", (name, title) => {
    expect(foldedTitleText({ name, purpose: "" })).toBe(title);
  });

  it("uses the purpose when the name is only a prefix", () => {
    expect(foldedTitleText({ name: "incident-", purpose: "Payments down\nmore" })).toBe(
      "Payments down",
    );
    expect(foldedTitleText({ name: "incident-", purpose: "" })).toBe("Incident");
  });

  it("stays within 80 characters", () => {
    expect(
      Array.from(foldedTitleText({ name: `incident-${"a".repeat(120)}`, purpose: "" })),
    ).toHaveLength(80);
  });
});

describe("buildFoldedBody", () => {
  const kickoff = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Payments are failing" }] }],
  };

  it.effect("builds purpose, kickoff and key updates that validate as comments", () =>
    Effect.gen(function* () {
      const body = buildFoldedBody({
        purpose: "Track the payments outage &amp; recovery",
        topic: "ignored",
        kickoff,
        keyUpdates: [
          { plainText: "Fixed\nin prod", createdAtMs: 2 },
          { plainText: "Root cause found", createdAtMs: 1 },
          { plainText: "  ", createdAtMs: 3 },
        ],
      });

      expect(body).toEqual({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Track the payments outage & recovery" }],
          },
          kickoff.content[0],
          {
            type: "paragraph",
            content: [{ type: "text", text: "Key updates", marks: [{ type: "bold" }] }],
          },
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "Root cause found" }],
                  },
                ],
              },
              {
                type: "listItem",
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "Fixed in prod" }] },
                ],
              },
            ],
          },
        ],
      });
      yield* validateTiptapDocument({ type: "comments", document: body });
    }),
  );

  it.effect("falls back to the topic and skips empty key updates", () =>
    Effect.gen(function* () {
      const body = buildFoldedBody({ purpose: " ", topic: "Status", kickoff, keyUpdates: [] });

      expect(body.content).toHaveLength(2);
      yield* validateTiptapDocument({ type: "comments", document: body });
    }),
  );

  it.effect("builds a valid body from the kickoff alone", () =>
    Effect.gen(function* () {
      const body = buildFoldedBody({ purpose: "", topic: "", kickoff, keyUpdates: [] });

      expect(body.content).toEqual(kickoff.content);
      yield* validateTiptapDocument({ type: "comments", document: body });
    }),
  );
});
