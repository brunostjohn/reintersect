import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_REINTERSECT_OWNER, CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import {
  hashSecret,
  PublicRecapQueries,
  publicRecapChromeKey,
  publicRecapPathsKey,
  publicRecapTokenKey,
} from "@reintersect/effect/calls";
import {
  AnalyticsTestLayer,
  RedisTestLayer,
  ResendTest,
  ResendTestLayer,
  runRedisCommand,
} from "@reintersect/effect/test";
import { shareUrl } from "@reintersect/effect/utils";
import { ConfigProvider, Duration, Effect, Layer, Option, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { SendCallRecapEmail } from "#jobs/sendCallRecapEmail";
import { CallSchedulingTest, CallSchedulingTestLayer } from "#testFixtures/callScheduling";
import { CALL_CREATOR_ID, CALL_ID, callRecord } from "#testFixtures/calls";

const environment = vi.hoisted(() => ({ dev: false }));

vi.mock("@reintersect/effect/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/effect/utils")>()),
  get dev() {
    return environment.dev;
  },
}));

const INVITE_ID = "invite-1";
const NOW_MS = Date.parse("2026-09-23T12:00:00.000Z");
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60_000;

const SUMMARY = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Pricing page ships Thursday",
  overview: { text: "The team agreed the pricing page ships on Thursday.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [
    { owner: "g1", text: "Send the partner brief.", due: "2026-09-26", cites: ["s1"] },
    { owner: "m1", text: "Update the plan table.", due: null, cites: ["s1"] },
  ],
  topics: [
    {
      title: "Pricing page",
      purpose: "decide",
      items: [{ _tag: "agreement", text: "Ship the pricing page on Thursday.", cites: ["s0"] }],
    },
  ],
};

const participant = (overrides: Record<string, unknown>) => ({
  guestName: null,
  inviteId: null,
  member: null,
  createdAt: new Date("2026-09-22T10:00:00.000Z"),
  firstJoinedAt: new Date("2026-09-22T10:00:00.000Z"),
  ...overrides,
});

const recapLink = (html: string) =>
  Array.from(html.matchAll(/href="([^"]+)"/g), ([, href]) => href).find((href) =>
    href.includes("/call/"),
  ) ?? "";

const inviteState = (overrides: Record<string, unknown> = {}) => ({
  id: INVITE_ID,
  callId: CALL_ID,
  email: "guest@example.com",
  invitedById: CALL_CREATOR_ID,
  cancelledAt: null as Date | null,
  recapTokenHash: null as string | null,
  recapExpiresAt: null as Date | null,
  recapSentAt: null as Date | null,
  call: callRecord({
    status: "ended",
    processingStatus: "ready",
    title: null,
    transcriptVersion: 1,
    summary: SUMMARY,
    organization: { name: "Acme" },
    participants: [
      participant({
        id: "participant-ada",
        kind: "member",
        member: { user: { name: "Ada Lovelace", firstName: "Ada", lastName: "Lovelace" } },
      }),
      participant({
        id: "participant-greta",
        kind: "guest",
        guestName: "Greta Guest",
        inviteId: INVITE_ID,
        firstJoinedAt: new Date("2026-09-22T10:01:00.000Z"),
      }),
    ],
  }),
  ...overrides,
});

const PublicRecapStubs = Layer.mergeAll(
  Layer.succeed(PublicRecapQueries, {
    chromeCall: () =>
      Effect.succeed([
        {
          id: CALL_ID,
          title: null,
          startedAt: new Date(NOW_MS - 3_600_000),
          endedAt: new Date(NOW_MS - 3_000_000),
          durationSeconds: 600,
          degraded: false,
          degradedGapMinutes: null,
          status: "ended",
          processingStatus: "ready",
          summary: SUMMARY,
          workspaceName: "Acme",
          workspaceLogo: null,
          workspaceLogoTransformedAt: null,
        },
      ]),
    chromeParticipants: () => Effect.succeed([]),
    speakerIds: () => Effect.succeed([]),
  } as never),
);

const recapTestLayer = (invite: ReturnType<typeof inviteState>, recapEmailsToGuests = true) => {
  const update = vi.fn(({ data }: { data: Record<string, unknown> }) => {
    Object.assign(invite, data);
    return Effect.succeed(invite);
  });
  const prisma = Layer.succeed(PrismaService, {
    callInvite: { findUnique: () => Effect.succeed(invite), update },
    organization: {
      findUniqueOrThrow: () => Effect.succeed({ callRecapEmailsToGuests: recapEmailsToGuests }),
    },
    callTranscriptSegment: { findMany: () => Effect.succeed([]) },
  } as never);

  const layer = Layer.mergeAll(
    prisma,
    ResendTestLayer,
    AnalyticsTestLayer,
    RedisTestLayer,
    CallSchedulingTestLayer,
    PublicRecapStubs,
  );

  return {
    update,
    provide: <A, E, R>(self: Effect.Effect<A, E, R>) =>
      self.pipe(
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        Effect.provide(layer),
      ),
  };
};

beforeEach(() => {
  environment.dev = false;
});

describe("SendCallRecapEmail", () => {
  it.effect("sends the recap once, stores only the token hash and expires it in 30 days", () => {
    const invite = inviteState();
    const { provide } = recapTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* TestClock.setTime(NOW_MS);
      yield* SendCallRecapEmail.run({ callInviteId: INVITE_ID }, Option.none());
      yield* SendCallRecapEmail.run({ callInviteId: INVITE_ID }, Option.none());

      const sent = yield* resend.getSentEmails;
      const payload = sent[0]?.payload as { subject: string; html: string; text: string };
      const url = new URL(recapLink(payload.html));
      const token = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");

      expect(sent).toHaveLength(1);
      expect(payload).toMatchObject({
        to: "guest@example.com",
        subject: "Your recap from your meeting with Acme",
      });
      expect(url.origin).toBe(shareUrl);
      expect(url.pathname).toBe(`/call/${token}`);
      expect(invite.recapTokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(invite.recapTokenHash).not.toBe(token);
      expect(invite.recapExpiresAt?.getTime()).toBe(NOW_MS + THIRTY_DAYS_MS);
      expect(invite.recapSentAt?.getTime()).toBe(NOW_MS);
      expect(invite).toMatchObject({ recapSentById: null });
      expect(payload.text.indexOf("Agreed")).toBeGreaterThan(-1);
      expect(payload.text.indexOf("Agreed")).toBeLessThan(payload.text.indexOf("Next steps"));
      expect(payload.text).toContain("Ship the pricing page on Thursday.");
      expect(payload.text).toContain("Send the partner brief.");
      expect(payload.text).toContain("You · Due Sep 26");
      expect(payload.text).toContain("Update the plan table.");
      expect(payload.text).toContain("Ada Lovelace");
      expect(payload.text).not.toContain("Unassigned");
      expect(payload.text).not.toContain("Greta Guest");
      expect(payload.html).not.toContain("Product");
      expect(payload.html).not.toContain("🚀");
    }).pipe(provide);
  });

  it.effect("names Reintersect on a step the call gave it, in the workspace's group", () => {
    const invite = inviteState({
      call: {
        ...inviteState().call,
        summary: {
          ...SUMMARY,
          counterpart: { name: "Northwind" },
          nextSteps: [
            ...SUMMARY.nextSteps,
            {
              owner: CALL_SUMMARY_REINTERSECT_OWNER,
              text: "Draft the pricing sheet.",
              due: null,
              cites: ["s1"],
            },
          ],
        },
      },
    });
    const { provide } = recapTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* TestClock.setTime(NOW_MS);
      yield* SendCallRecapEmail.run({ callInviteId: INVITE_ID }, Option.none());

      const sent = yield* resend.getSentEmails;
      const payload = sent[0]?.payload as { text: string };

      expect(payload.text).toMatch(/Draft the pricing sheet\.\s*Reintersect/);
      expect(payload.text.indexOf("Update the plan table.")).toBeLessThan(
        payload.text.indexOf("Draft the pricing sheet."),
      );
      expect(payload.text).not.toContain("Unassigned");
    }).pipe(provide);
  });

  it.effect("warms the summary chrome, token and path, and revalidates at expiry", () => {
    const invite = inviteState();
    const { provide } = recapTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;
      const scheduling = yield* CallSchedulingTest;

      yield* TestClock.setTime(NOW_MS);
      yield* SendCallRecapEmail.run({ callInviteId: INVITE_ID }, Option.none());

      const sent = yield* resend.getSentEmails;
      const payload = sent[0]?.payload as { html: string } | undefined;
      const url = new URL(recapLink(payload?.html ?? ""));
      const token = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
      const [chrome, access, paths, recapKeys] = yield* runRedisCommand((redis) =>
        Promise.all([
          redis.get(publicRecapChromeKey(CALL_ID)),
          redis.get(publicRecapTokenKey(hashSecret(token))),
          redis.smembers(publicRecapPathsKey(CALL_ID)),
          redis.keys("recap:*"),
        ]),
      );
      const cached = JSON.parse(chrome ?? "null");

      expect(cached).toMatchObject({ call: { title: null, workspaceName: "Acme" } });
      expect(Object.keys(cached).sort()).toStrictEqual([
        "call",
        "participants",
        "probableRefs",
        "summary",
      ]);
      expect(cached.call).not.toHaveProperty("circle");
      expect(cached.call).not.toHaveProperty("conversationTitle");
      expect(recapKeys.sort()).toStrictEqual(
        [
          publicRecapChromeKey(CALL_ID),
          publicRecapPathsKey(CALL_ID),
          publicRecapTokenKey(hashSecret(token)),
        ].sort(),
      );
      expect(JSON.parse(access ?? "null")).toEqual({
        _tag: "guest",
        callId: CALL_ID,
        inviteId: INVITE_ID,
        expiresAt: NOW_MS + THIRTY_DAYS_MS,
        participantIds: ["participant-greta"],
      });
      expect(paths).toEqual([token]);
      expect(yield* scheduling.getScheduled).toEqual([
        {
          kind: "publicRecapRevalidation",
          options: {
            callIds: [CALL_ID],
            delayMs: THIRTY_DAYS_MS + Duration.toMillis(Duration.minutes(1)),
          },
        },
      ]);
    }).pipe(provide);
  });

  it.effect("skips an invite whose recap already went out", () => {
    const { provide, update } = recapTestLayer(inviteState({ recapSentAt: new Date(NOW_MS) }));

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* SendCallRecapEmail.run({ callInviteId: INVITE_ID }, Option.none());

      expect(yield* resend.getSentEmails).toStrictEqual([]);
      expect(update).not.toHaveBeenCalled();
    }).pipe(provide);
  });

  it.effect("stops a queued recap once the workspace turns guest recaps off", () => {
    const invite = inviteState();
    const { provide, update } = recapTestLayer(invite, false);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;
      const scheduling = yield* CallSchedulingTest;

      yield* SendCallRecapEmail.run({ callInviteId: INVITE_ID }, Option.none());

      expect(yield* resend.getSentEmails).toStrictEqual([]);
      expect(update).not.toHaveBeenCalled();
      expect(invite.recapTokenHash).toBeNull();
      expect(yield* scheduling.getScheduled).toStrictEqual([]);
    }).pipe(provide);
  });

  it.effect(
    "sends a member's manual send while guest recaps are off and records who sent it",
    () => {
      const invite = inviteState();
      const { provide } = recapTestLayer(invite, false);

      return Effect.gen(function* () {
        const resend = yield* ResendTest;

        yield* TestClock.setTime(NOW_MS);
        yield* SendCallRecapEmail.run(
          { callInviteId: INVITE_ID, sentById: CALL_CREATOR_ID },
          Option.none(),
        );

        expect(yield* resend.getSentEmails).toHaveLength(1);
        expect(invite.recapSentAt?.getTime()).toBe(NOW_MS);
        expect(invite).toMatchObject({ recapSentById: CALL_CREATOR_ID });
      }).pipe(provide);
    },
  );

  it.effect("sends a manual send again to a guest who already has the recap", () => {
    const invite = inviteState({ recapSentAt: new Date(NOW_MS - 60_000) });
    const { provide } = recapTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* TestClock.setTime(NOW_MS);
      yield* SendCallRecapEmail.run(
        { callInviteId: INVITE_ID, sentById: CALL_CREATOR_ID },
        Option.none(),
      );

      expect(yield* resend.getSentEmails).toHaveLength(1);
      expect(invite.recapSentAt?.getTime()).toBe(NOW_MS);
    }).pipe(provide);
  });

  it.effect("never sends a manual send to a cancelled invite", () => {
    const { provide, update } = recapTestLayer(inviteState({ cancelledAt: new Date(NOW_MS) }));

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* SendCallRecapEmail.run(
        { callInviteId: INVITE_ID, sentById: CALL_CREATOR_ID },
        Option.none(),
      );

      expect(yield* resend.getSentEmails).toStrictEqual([]);
      expect(update).not.toHaveBeenCalled();
    }).pipe(provide);
  });

  it.effect("skips delivery and token issue in local development", () => {
    environment.dev = true;

    const invite = inviteState();
    const { provide, update } = recapTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* SendCallRecapEmail.run({ callInviteId: INVITE_ID }, Option.none());

      expect(yield* resend.getSentEmails).toStrictEqual([]);
      expect(update).not.toHaveBeenCalled();
      expect(invite.recapTokenHash).toBeNull();
    }).pipe(provide);
  });
});
