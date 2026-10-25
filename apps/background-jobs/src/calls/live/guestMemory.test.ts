import type { FoundPerson, RetrievedMemory } from "@reintersect/agent-memory";
import type { EchoCitation } from "./echoReads";
import type { GuestMemoryOptions } from "./guestMemory";
import type { LiveMemoryReach } from "./memoryReach";
import type { ListenerCall } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { guestMemoryEcho } from "./guestMemory";

const CALL: ListenerCall = {
  callId: "call_live_1",
  roomName: "call_call_live_1",
  organizationId: "org_1",
  teamId: "team_1",
  postId: "post_live_1",
  teamSlug: "product",
  createdByMemberId: "mem_bruno",
  createdByUserId: "user_bruno",
};

const STARTED_AT = new Date("2026-09-02T15:00:00.000Z");

const GUEST_STEP = {
  owner: "g1",
  text: "Alex sends the security questionnaire.",
  due: null,
  cites: ["s1"],
};

const MEMBER_STEP = {
  owner: "m1",
  text: "Send Alex an SSO timeline by Sep 20.",
  due: null,
  cites: ["s2"],
};

const SUMMARY = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Alex asked for SSO before the renewal",
  overview: { text: "Alex asked for SSO and the team promised a timeline.", cites: ["s0"] },
  purposes: ["pitched"],
  counterpart: { name: "Acme" },
  nextSteps: [GUEST_STEP, MEMBER_STEP],
  topics: [
    {
      title: "SSO",
      purpose: "pitched",
      items: [
        {
          _tag: "concern",
          text: "Acme needs SSO before the renewal.",
          raisedBy: "g1",
          addressed: false,
          cites: ["s0"],
        },
      ],
    },
  ],
};

const EARLIER_CALL = {
  id: "call_old",
  title: "Acme renewal",
  postId: "post_old",
  summary: SUMMARY,
  startedAt: STARTED_AT,
  createdAt: STARTED_AT,
  timeZone: "UTC",
  createdBy: { timeZone: null },
  post: { aiGeneratedTitle: null, team: { slug: "product" } },
};

const CITATION: EchoCitation = {
  observedAt: new Date("2026-08-20T09:00:00.000Z"),
  permalink: "https://app.example/circles/product/conversation/post_acme",
  quote: "Alex runs procurement at Acme.",
  sourceLabel: "Conversation · Acme",
};

const fact = (overrides: Partial<RetrievedMemory> = {}): RetrievedMemory => ({
  id: "mem_alex",
  text: "Alex Kim runs procurement at Acme.",
  kind: "knowledge",
  salience: "useful",
  entities: ["alex kim", "acme"],
  scope: { kind: "circle", organizationId: "org_1", teamId: "team_1" },
  aboutMemberId: null,
  createdAt: CITATION.observedAt,
  validUntil: null,
  dueAt: null,
  tag: null,
  score: 1,
  hop: 0,
  sources: [],
  ...overrides,
});

const person = (overrides: Partial<FoundPerson> = {}): FoundPerson => ({
  name: "Alex Kim",
  memberId: null,
  member: false,
  facts: [fact()],
  relations: [],
  ...overrides,
});

interface GuestLayerOptions {
  readonly earlier?: object | null;
  readonly people?: ReadonlyArray<FoundPerson>;
  readonly kept?: ReadonlyArray<string>;
}

const DESIGN_SCOPE = { kind: "circle" as const, organizationId: "org_1", teamId: "team_design" };

const OPEN_REACH: LiveMemoryReach = { connected: false, publicScopes: [DESIGN_SCOPE] };

const guestLayer = ({ earlier = null, people = [], kept = [] }: GuestLayerOptions) => {
  const findFirst = vi.fn(() => Effect.succeed(earlier));
  const findPeople = vi.fn(() => Effect.succeed(people));
  const findMany = vi.fn(() => Effect.succeed(kept.map((text) => ({ text }))));

  return {
    findFirst,
    findPeople,
    findMany,
    layer: Layer.mergeAll(
      Layer.succeed(PrismaService, { call: { findFirst }, agentMemory: { findMany } } as never),
      Layer.succeed(AgentMemory, { entities: { findPeople } } as never),
    ),
  };
};

const options = (overrides: Partial<GuestMemoryOptions> = {}): GuestMemoryOptions => ({
  call: CALL,
  identity: "guest:participant_alex",
  participantId: "participant_alex",
  name: "Alex Kim",
  email: "Alex@Acme.com",
  verified: true,
  reads: {
    memoryReach: () => Effect.succeed(OPEN_REACH),
    newestProvenance: ({ memoryId }) =>
      Effect.succeed(memoryId === "mem_alex" ? Option.some(CITATION) : Option.none()),
  },
  ...overrides,
});

describe("guestMemoryEcho", () => {
  it.effect("recalls the last call in this circle with the guest and the promise owed", () => {
    const { findFirst, findPeople, layer } = guestLayer({ earlier: EARLIER_CALL });

    return Effect.gen(function* () {
      const echo = Option.getOrThrow(yield* guestMemoryEcho(options()));

      expect(echo).toStrictEqual({
        id: "call_live_1_guest_participant_alex",
        kind: "guest",
        text: "Last call with Alex · Sep 2: Alex asked for SSO before the renewal",
        quote: "Send Alex an SSO timeline by Sep 20.",
        permalink: expect.stringContaining(
          "/circles/product/conversation/post_old/call/call_old/summary?source=echo",
        ),
        observedAt: STARTED_AT,
        sourceLabel: expect.any(String),
        memberId: null,
        action: null,
        atMs: null,
      });
      expect(findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            teamId: "team_1",
            id: { not: "call_live_1" },
            status: "ended",
            processingStatus: "ready",
            OR: [
              {
                participants: {
                  some: { guestEmail: { equals: "Alex@Acme.com", mode: "insensitive" } },
                },
              },
              { invites: { some: { email: { equals: "Alex@Acme.com", mode: "insensitive" } } } },
            ],
          }),
        }),
      );
      expect(findPeople).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves the quote empty when no member owes the guest anything", () => {
    const { layer } = guestLayer({
      earlier: { ...EARLIER_CALL, summary: { ...SUMMARY, nextSteps: [GUEST_STEP] } },
    });

    return Effect.gen(function* () {
      const echo = Option.getOrThrow(yield* guestMemoryEcho(options()));

      expect(echo.quote).toBeNull();
    }).pipe(Effect.provide(layer));
  });

  it.effect("quotes the promise while the commitment mirrored from that call is open", () => {
    const { findMany, layer } = guestLayer({
      earlier: EARLIER_CALL,
      kept: ["Grace: Book the follow-up with Acme."],
    });

    return Effect.gen(function* () {
      const echo = Option.getOrThrow(yield* guestMemoryEcho(options()));

      expect(echo.quote).toBe("Send Alex an SSO timeline by Sep 20.");
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: "org_1",
            kind: "commitment",
            keptAt: { not: null },
            provenance: { some: { sourceKind: "call", callId: "call_old" } },
          }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("recalls only the headline once the member kept that promise", () => {
    const { layer } = guestLayer({
      earlier: EARLIER_CALL,
      kept: ["Grace: Send Alex an SSO timeline by Sep 20."],
    });

    return Effect.gen(function* () {
      const echo = Option.getOrThrow(yield* guestMemoryEcho(options()));

      expect(echo.text).toBe("Last call with Alex · Sep 2: Alex asked for SSO before the renewal");
      expect(echo.quote).toBeNull();
    }).pipe(Effect.provide(layer));
  });

  it.effect("quotes the next open promise a member made once the first one is kept", () => {
    const { layer } = guestLayer({
      earlier: {
        ...EARLIER_CALL,
        summary: {
          ...SUMMARY,
          nextSteps: [
            MEMBER_STEP,
            GUEST_STEP,
            { ...MEMBER_STEP, text: "Book the SSO demo with Alex.", cites: ["s3"] },
          ],
        },
      },
      kept: ["Grace: Send Alex an SSO timeline by Sep 20."],
    });

    return Effect.gen(function* () {
      const echo = Option.getOrThrow(yield* guestMemoryEcho(options()));

      expect(echo.quote).toBe("Book the SSO demo with Alex.");
    }).pipe(Effect.provide(layer));
  });

  it.effect("falls back to what memory knows about the guest when there is no earlier call", () => {
    const { layer } = guestLayer({ people: [person({ name: "Alex", facts: [] }), person()] });

    return Effect.gen(function* () {
      const echo = Option.getOrThrow(yield* guestMemoryEcho(options({ name: "Alex" })));

      expect(echo).toStrictEqual({
        id: "call_live_1_guest_participant_alex",
        kind: "guest",
        text: "Alex Kim runs procurement at Acme.",
        quote: CITATION.quote,
        permalink: CITATION.permalink,
        observedAt: CITATION.observedAt,
        sourceLabel: CITATION.sourceLabel,
        memberId: null,
        action: null,
        atMs: null,
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("looks for the guest in the circle, the workspace and its public circles", () => {
    const { findPeople, layer } = guestLayer({ people: [person()] });

    return Effect.gen(function* () {
      yield* guestMemoryEcho(options({ email: null }));

      expect(findPeople).toHaveBeenCalledWith(
        expect.objectContaining({
          scopes: [
            { kind: "circle", organizationId: "org_1", teamId: "team_1" },
            { kind: "workspace", organizationId: "org_1" },
            DESIGN_SCOPE,
          ],
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("looks for the guest in the circle alone when the circle is connected", () => {
    const { findPeople, layer } = guestLayer({ people: [person()] });

    return Effect.gen(function* () {
      yield* guestMemoryEcho(
        options({
          email: null,
          reads: {
            memoryReach: () => Effect.succeed({ connected: true, publicScopes: [] }),
            newestProvenance: () => Effect.succeed(Option.some(CITATION)),
          },
        }),
      );

      expect(findPeople).toHaveBeenCalledWith(
        expect.objectContaining({
          scopes: [{ kind: "circle", organizationId: "org_1", teamId: "team_1" }],
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips the earlier call search for a guest without an email", () => {
    const { findFirst, layer } = guestLayer({ earlier: EARLIER_CALL, people: [person()] });

    return Effect.gen(function* () {
      const echo = yield* guestMemoryEcho(options({ email: null }));

      expect(findFirst).not.toHaveBeenCalled();
      expect(Option.map(echo, ({ text }) => text)).toStrictEqual(
        Option.some("Alex Kim runs procurement at Acme."),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect.each([
    { case: "memory knows nobody by that name", people: [person({ name: "Jordan Lee" })] },
    {
      case: "the only match is a member",
      people: [person({ memberId: "mem_alex", member: true })],
    },
    {
      case: "the fact cannot be cited",
      people: [person({ facts: [fact({ id: "mem_uncited" })] })],
    },
  ])("says nothing when $case", ({ people }) => {
    const { layer } = guestLayer({ people });

    return Effect.gen(function* () {
      expect(yield* guestMemoryEcho(options())).toStrictEqual(Option.none());
    }).pipe(Effect.provide(layer));
  });

  it.effect("recalls nothing for a link guest who typed a known email", () => {
    const { findFirst, findPeople, layer } = guestLayer({
      earlier: EARLIER_CALL,
      people: [person()],
    });

    return Effect.gen(function* () {
      expect(yield* guestMemoryEcho(options({ verified: false }))).toStrictEqual(Option.none());
      expect(findFirst).not.toHaveBeenCalled();
      expect(findPeople).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("still recalls the last call for a guest who entered on their sent invite", () => {
    const { layer } = guestLayer({ earlier: EARLIER_CALL });

    return Effect.gen(function* () {
      const echo = yield* guestMemoryEcho(options({ verified: true }));

      expect(Option.map(echo, ({ text }) => text)).toStrictEqual(
        Option.some("Last call with Alex · Sep 2: Alex asked for SSO before the renewal"),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips an earlier call whose summary no longer reads", () => {
    const { layer } = guestLayer({
      earlier: { ...EARLIER_CALL, summary: { headline: "half a summary" } },
    });

    return Effect.gen(function* () {
      expect(yield* guestMemoryEcho(options())).toStrictEqual(Option.none());
    }).pipe(Effect.provide(layer));
  });
});
