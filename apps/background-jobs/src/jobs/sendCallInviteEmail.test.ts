import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  hashSecret,
  PublicRsvpQueries,
  publicRsvpInviteKey,
  publicRsvpPathsKey,
} from "@reintersect/effect/calls";
import {
  AnalyticsTestLayer,
  PosthogTest,
  RedisTestLayer,
  ResendTest,
  ResendTestLayer,
  runRedisCommand,
} from "@reintersect/effect/test";
import { shareUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { type LoadedCallInvite, prepareCallInviteCalendar } from "#calls/inviteEmail";
import { SendCallInviteEmail } from "#jobs/sendCallInviteEmail";
import { CallSchedulingTest, CallSchedulingTestLayer } from "#testFixtures/callScheduling";
import { CALL_CREATOR_ID, CALL_ID, callRecord } from "#testFixtures/calls";

vi.mock("@reintersect/effect/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/effect/utils")>()),
  dev: false,
}));

const INVITE_ID = "invite-1";

const MOVER = {
  id: "member-mover",
  userId: "user-mover",
  user: { name: "Grace Hopper", firstName: "Grace", lastName: "Hopper" },
};

const inviteState = (overrides: Record<string, unknown> = {}) => ({
  id: INVITE_ID,
  callId: CALL_ID,
  email: "guest@example.com",
  invitedById: CALL_CREATOR_ID,
  tokenHash: null as string | null,
  sentAt: null as Date | null,
  cancelledAt: null as Date | null,
  call: callRecord({
    status: "scheduled",
    scheduledFor: new Date("2026-09-24T22:00:00.000Z"),
    durationMinutes: 45,
    timeZone: "America/Los_Angeles",
    organization: { name: "Acme", logo: null, imageTransformedAt: null },
  }),
  invitedBy: {
    id: CALL_CREATOR_ID,
    userId: "user-1",
    timeZone: "America/Los_Angeles",
    user: { name: "Ada Lovelace", firstName: "Ada", lastName: "Lovelace" },
  },
  ...overrides,
});

const RSVP_ROW = {
  inviteId: INVITE_ID,
  callId: CALL_ID,
  email: "guest@example.com",
  rsvp: null,
  cancelledAt: null,
  title: null,
  scheduledFor: new Date("2026-09-24T22:00:00.000Z"),
  durationMinutes: 45,
  status: "scheduled",
  shareToken: "share-token",
  workspaceName: "Acme",
  workspaceLogo: null,
  workspaceLogoTransformedAt: null,
  inviterId: CALL_CREATOR_ID,
  inviterName: "Ada Lovelace",
  inviterFirstName: "Ada",
  inviterLastName: "Lovelace",
  inviterImage: null,
  inviterImageTransformedAt: null,
};

const RsvpPageStubs = Layer.mergeAll(
  Layer.succeed(PublicRsvpQueries, {
    inviteByTokenHash: () => Effect.succeed([RSVP_ROW]),
  } as never),
);

const inviteTestLayer = (invite: ReturnType<typeof inviteState>) => {
  const update = vi.fn(({ data }: { data: Record<string, unknown> }) => {
    Object.assign(invite, data);
    return Effect.succeed(invite);
  });
  const prisma = Layer.succeed(PrismaService, {
    callInvite: { findUnique: () => Effect.succeed(invite), update },
    member: { findFirst: () => Effect.succeed(null), findUnique: () => Effect.succeed(MOVER) },
  } as never);

  return {
    update,
    layer: Layer.mergeAll(
      prisma,
      ResendTestLayer,
      AnalyticsTestLayer,
      RedisTestLayer,
      CallSchedulingTestLayer,
      RsvpPageStubs,
    ),
  };
};

const rsvpLink = (href: string) => {
  const url = new URL(href);

  return {
    origin: url.origin,
    path: url.pathname.replace(/[A-Za-z0-9_-]{43}$/, "<token>"),
    choice: url.searchParams.get("choice"),
    token: decodeURIComponent(url.pathname.split("/").at(-1) ?? ""),
  };
};

const sentLinks = (html: string) =>
  Array.from(html.matchAll(/href="([^"]+)"/g), ([, href]) => href.replaceAll("&amp;", "&"));

const rsvpHref = (html: string, choice: "going" | "maybe" | "declined") =>
  sentLinks(html).find((href) => href.includes("/rsvp/") && href.endsWith(`choice=${choice}`)) ??
  "";

const calendarLines = (content: unknown) =>
  String(content)
    .replace(/\r?\n[ \t]/g, "")
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("DTSTAMP"));

const pageCalendar = (invite: ReturnType<typeof inviteState>, token: string) =>
  Effect.map(
    prepareCallInviteCalendar({ invite: invite as unknown as LoadedCallInvite, token }),
    Option.map(calendarLines),
  );

describe("SendCallInviteEmail", () => {
  it.effect("offers the RSVP page the same calendar event the email attaches", () => {
    const invite = inviteState();
    const { layer } = inviteTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* SendCallInviteEmail.run({ callInviteId: INVITE_ID, kind: "invite" }, Option.none());

      const payload = (yield* resend.getSentEmails)[0]?.payload as unknown as {
        readonly attachments: ReadonlyArray<{ readonly content: string }>;
        readonly html: string;
      };
      const { token } = rsvpLink(rsvpHref(payload.html, "going"));

      expect(yield* pageCalendar(invite, token)).toStrictEqual(
        Option.some(calendarLines(payload.attachments[0]?.content)),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("sends the invite once with a calendar request and a hashed token", () => {
    const invite = inviteState();
    const { layer } = inviteTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;
      const posthog = yield* PosthogTest;

      yield* SendCallInviteEmail.run({ callInviteId: INVITE_ID, kind: "invite" }, Option.none());
      yield* SendCallInviteEmail.run({ callInviteId: INVITE_ID, kind: "invite" }, Option.none());

      const sent = yield* resend.getSentEmails;
      const events = yield* posthog.getCapturedEvents;

      expect(sent).toHaveLength(1);
      expect(sent[0]?.payload).toMatchObject({
        from: "Reintersect <hello@reintersect.com>",
        to: "guest@example.com",
        subject: "Ada Lovelace invited you to a meeting with Acme",
        attachments: [
          {
            filename: "invite.ics",
            contentType: "text/calendar; method=REQUEST",
            content: expect.stringContaining("METHOD:REQUEST"),
          },
        ],
      });
      const payload = sent[0]?.payload as unknown as {
        readonly attachments: ReadonlyArray<{ readonly content: string }>;
        readonly html: string;
        readonly text: string;
      };
      const ics = String(payload.attachments[0]?.content).replace(/\r?\n[ \t]/g, "");

      expect(sent[0]?.payload).toMatchObject({ replyTo: "calls@rsvp.reintersect.com" });
      expect(ics).toContain('ORGANIZER;CN="Reintersect":MAILTO:calls@rsvp.reintersect.com');
      expect(ics).toContain(
        'ATTENDEE;RSVP=TRUE;ROLE="REQ-PARTICIPANT";PARTSTAT="NEEDS-ACTION";CN="guest@example.com":mailto:guest@example.com',
      );
      expect(ics).toContain("SUMMARY:Meeting with Acme");
      expect(ics).not.toContain("Pricing page");
      expect(payload.html).not.toContain("Pricing page");
      expect(payload.html).not.toContain("Product");
      expect(payload.html).not.toContain("🚀");
      expect(ics).toContain("SEQUENCE:0");
      expect(ics).toMatch(
        /DESCRIPTION:.*Join the meeting: https?:\/\/.*\/call\/share-token\?invite=/,
      );
      const going = rsvpLink(rsvpHref(payload.html, "going"));
      const [page, paths] = yield* runRedisCommand((redis) =>
        Promise.all([
          redis.get(publicRsvpInviteKey(hashSecret(going.token))),
          redis.smembers(publicRsvpPathsKey(CALL_ID)),
        ]),
      );

      expect(payload.text).toContain("Ada Lovelace invited you to");
      expect(payload.text).toContain("Join the meeting");
      expect(
        Array.from(["going", "maybe", "declined"] as const, (choice) =>
          rsvpLink(rsvpHref(payload.html, choice)),
        ),
      ).toStrictEqual(
        Array.from(["going", "maybe", "declined"] as const, (choice) => ({
          origin: new URL(shareUrl).origin,
          path: "/rsvp/<token>",
          choice,
          token: going.token,
        })),
      );
      expect(hashSecret(going.token)).toBe(invite.tokenHash);
      expect(JSON.parse(page ?? "null")).toMatchObject({
        callId: CALL_ID,
        response: {
          call: {
            title: null,
            status: "scheduled",
            shareToken: "share-token",
          },
          inviter: { id: CALL_CREATOR_ID, name: "Ada Lovelace" },
          invite: { email: "guest@example.com", rsvp: null, closed: false },
        },
      });
      expect(paths).toEqual([going.token]);
      expect(invite.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(invite.sentAt).toBeInstanceOf(Date);
      expect(events).toContainEqual(
        expect.objectContaining({
          event: "call_invite_sent",
          properties: expect.objectContaining({ call_id: CALL_ID, kind: "invite" }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("uses the call title for the calendar event and the subject when it is set", () => {
    const invite = inviteState();
    invite.call = { ...invite.call, title: "Pricing review" } as typeof invite.call;
    const { layer } = inviteTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* SendCallInviteEmail.run({ callInviteId: INVITE_ID, kind: "invite" }, Option.none());

      const sent = yield* resend.getSentEmails;

      expect(sent[0]?.payload).toMatchObject({
        subject: "Ada Lovelace invited you to a meeting: Pricing review",
        attachments: [{ content: expect.stringContaining("SUMMARY:Pricing review") }],
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("invites a guest into a live call with the join link and no calendar or RSVP", () => {
    const invite = inviteState();
    invite.call = { ...invite.call, status: "live" } as typeof invite.call;
    const { layer } = inviteTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;
      const posthog = yield* PosthogTest;

      yield* SendCallInviteEmail.run({ callInviteId: INVITE_ID, kind: "invite" }, Option.none());

      const sent = yield* resend.getSentEmails;
      const payload = sent[0]?.payload as unknown as {
        readonly attachments: ReadonlyArray<unknown>;
        readonly html: string;
      };
      const links = sentLinks(payload.html);

      expect(sent).toHaveLength(1);
      expect(sent[0]?.payload).toMatchObject({
        subject: "Ada Lovelace invited you to a meeting happening now",
      });
      expect(payload.attachments).toStrictEqual([]);
      expect(links).toContainEqual(
        expect.stringMatching(/\/call\/share-token\?invite=[A-Za-z0-9_-]{43}$/),
      );
      expect(links.some((href) => href.includes("/rsvp/"))).toBe(false);
      expect(links.some((href) => href.includes("calendar.google.com"))).toBe(false);
      expect(invite.sentAt).toBeInstanceOf(Date);
      expect(yield* posthog.getCapturedEvents).toContainEqual(
        expect.objectContaining({
          event: "call_invite_sent",
          properties: expect.objectContaining({ call_id: CALL_ID, kind: "invite" }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("sends a calendar cancellation for a delivered invite and refreshes its page", () => {
    const invite = inviteState({ tokenHash: "a".repeat(64), sentAt: new Date() });
    const { layer } = inviteTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;
      const scheduling = yield* CallSchedulingTest;

      yield* SendCallInviteEmail.run({ callInviteId: INVITE_ID, kind: "cancel" }, Option.none());

      const sent = yield* resend.getSentEmails;

      expect(sent).toHaveLength(1);
      expect(sent[0]?.payload).toMatchObject({
        subject: "Cancelled: meeting with Acme",
        attachments: [
          {
            contentType: "text/calendar; method=CANCEL",
            content: expect.stringContaining("SEQUENCE:1"),
          },
        ],
        replyTo: "calls@rsvp.reintersect.com",
      });
      expect(invite.cancelledAt).toBeInstanceOf(Date);
      expect(yield* pageCalendar(invite, "any-token")).toStrictEqual(
        Option.some(
          calendarLines(
            (
              sent[0]?.payload as unknown as
                | { attachments: ReadonlyArray<{ content: string }> }
                | undefined
            )?.attachments[0]?.content,
          ),
        ),
      );
      expect(yield* scheduling.getScheduled).toEqual([
        { kind: "publicRecapRevalidation", options: { callIds: [CALL_ID], delayMs: 0 } },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("does not send a cancellation for an invite that never went out", () => {
    const { layer, update } = inviteTestLayer(inviteState());

    return Effect.gen(function* () {
      const resend = yield* ResendTest;

      yield* SendCallInviteEmail.run({ callInviteId: INVITE_ID, kind: "cancel" }, Option.none());

      expect(yield* resend.getSentEmails).toStrictEqual([]);
      expect(update).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});

describe("SendCallInviteEmail moved", () => {
  const PREVIOUS_START = new Date("2026-09-23T18:00:00.000Z");

  const movedInvite = (scheduleSequence: number) => {
    const invite = inviteState({ tokenHash: "a".repeat(64), sentAt: new Date(0) });
    invite.call = { ...invite.call, scheduleSequence } as typeof invite.call;
    return invite;
  };

  const movedPayload = {
    callInviteId: INVITE_ID,
    kind: "moved" as const,
    move: {
      movedByMemberId: MOVER.id,
      previousScheduledForMs: PREVIOUS_START.getTime(),
      scheduleSequence: 1,
    },
  };

  it.effect("sends the new time with a calendar update on the same event and fresh links", () => {
    const invite = movedInvite(1);
    const { layer } = inviteTestLayer(invite);

    return Effect.gen(function* () {
      const resend = yield* ResendTest;
      const posthog = yield* PosthogTest;

      yield* SendCallInviteEmail.run(movedPayload, Option.none());

      const sent = yield* resend.getSentEmails;
      const payload = sent[0]?.payload as unknown as {
        readonly attachments: ReadonlyArray<{ readonly content: string }>;
        readonly html: string;
        readonly text: string;
      };
      const ics = String(payload.attachments[0]?.content).replace(/\r?\n[ \t]/g, "");
      const going = rsvpLink(rsvpHref(payload.html, "going"));

      expect(sent).toHaveLength(1);
      expect(sent[0]?.payload).toMatchObject({
        to: "guest@example.com",
        subject: "Moved: meeting with Acme",
        attachments: [{ contentType: "text/calendar; method=REQUEST" }],
      });
      expect(ics).toContain(`UID:${CALL_ID}@reintersect.com`);
      expect(ics).toContain("SEQUENCE:1");
      expect(payload.text).toContain("Grace Hopper moved the");
      expect(payload.text).toContain("It was");
      expect(hashSecret(going.token)).toBe(invite.tokenHash);
      expect(invite.tokenHash).not.toBe("a".repeat(64));
      expect(invite.sentAt).toStrictEqual(new Date(0));
      expect(yield* posthog.getCapturedEvents).toContainEqual(
        expect.objectContaining({
          event: "call_invite_sent",
          properties: expect.objectContaining({ call_id: CALL_ID, kind: "moved" }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips a move that a later move replaced, and a guest never sent the invite", () => {
    const superseded = movedInvite(2);
    const neverSent = { ...movedInvite(1), sentAt: null };

    return Effect.forEach(
      [superseded, neverSent],
      (invite) =>
        Effect.gen(function* () {
          const resend = yield* ResendTest;

          yield* SendCallInviteEmail.run(movedPayload, Option.none());

          expect(yield* resend.getSentEmails).toStrictEqual([]);
        }).pipe(Effect.provide(inviteTestLayer(invite).layer)),
      { discard: true },
    );
  });
});
