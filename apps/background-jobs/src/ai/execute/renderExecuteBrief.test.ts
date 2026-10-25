import { describe, expect, it } from "@effect/vitest";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { appUrl, SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { memberActorRow } from "#testFixtures/actors";
import { ExecuteBriefUnavailableError } from "./errors";
import { renderExecuteBrief } from "./renderExecuteBrief";

const AS_OF = new Date("2026-08-28T10:00:00.000Z");
const OWNER_ID = "member-owner";
const ACTOR_ID = "member-actor";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const post = {
  id: "post-1",
  title: doc("Launch plan"),
  content: doc("Ship the onboarding rewrite by Friday."),
  createdAt: new Date("2026-08-20T09:00:00.000Z"),
  currentDecisionId: "decision-1" as string | null,
  team: { id: "team-1", name: "Design", slug: "design" },
  author: memberActorRow({ id: "member-grace", user: { firstName: "Grace", lastName: "Hopper" } }),
};

const replies = [
  {
    id: "reply-1",
    repliesToId: null,
    content: doc(`Let's do it${SYSTEM_METADATA_SENTINEL}`),
    createdAt: new Date("2026-08-21T09:00:00.000Z"),
    author: memberActorRow({ id: "member-bob", user: { firstName: "Bob", lastName: "Smith" } }),
  },
];

const callRow = {
  id: "call-1",
  postId: post.id,
  title: "Retry budget review",
  status: "ended",
  processingStatus: "ready",
  scheduledFor: null,
  durationMinutes: null,
  startedAt: new Date("2026-08-25T14:00:00.000Z"),
  durationSeconds: 1800,
  transcriptVersion: 1,
  summaryTranscriptVersion: 1,
  summary: {
    schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
    headline: "Agreed to cap retries at five.",
    overview: { text: "They compared caps.", cites: ["s1"] },
    purposes: ["decide"],
    counterpart: null,
    nextSteps: [{ owner: "m1", text: "Draft the backoff", due: null, cites: ["s6"] }],
    topics: [
      {
        title: "Retry caps",
        purpose: "decide",
        items: [
          { _tag: "agreement", text: "Cap retries at five.", cites: ["s4"] },
          {
            _tag: "question",
            text: "Who tells partners?",
            askedBy: null,
            answer: null,
            cites: ["s9"],
          },
        ],
      },
    ],
  },
  degraded: false,
  degradedGapMinutes: null,
  liveHeadline: null,
  createdAt: new Date("2026-08-24T09:00:00.000Z"),
  timelineOriginMs: null,
  createdBy: { user: { name: "Grace Hopper", firstName: "Grace", lastName: "Hopper" } },
  team: { slug: "design" },
  post: { id: post.id, title: doc("Launch plan"), aiGeneratedTitle: null },
  participants: [
    {
      id: "participant-1",
      kind: "member",
      guestName: null,
      firstJoinedAt: new Date("2026-08-25T14:00:00.000Z"),
      createdAt: new Date("2026-08-24T09:00:00.000Z"),
      invitedAt: null,
      rsvp: null,
      member: { user: { name: "Bob Smith", firstName: "Bob", lastName: "Smith" } },
    },
  ],
  invites: [],
  _count: { chatMessages: 0 },
};

interface LayerOptions {
  readonly focusReply?: (typeof replies)[number] | null;
  readonly accessiblePost?: typeof post | null;
  readonly existingPost?: { id: string } | null;
  readonly owner?: { userId: string } | null;
  readonly calls?: ReadonlyArray<typeof callRow>;
}

const makeLayer = (options: LayerOptions = {}) => {
  const findMany = vi.fn(() => Effect.succeed(replies));
  const count = vi.fn(() => Effect.succeed(replies.length));
  const commentFindFirst = vi.fn(() =>
    Effect.succeed(options.focusReply === undefined ? replies[0] : options.focusReply),
  );
  const decisionFindFirst = vi.fn(() =>
    Effect.succeed({
      titleText: "Rewrite onboarding",
      summaryText: "We rewrite it.",
      createdAt: new Date("2026-08-27T09:00:00.000Z"),
    }),
  );
  const owner = options.owner === undefined ? { userId: "user-owner" } : options.owner;
  const callFindMany = vi.fn(() => Effect.succeed(options.calls ?? []));
  const memberFindUnique = vi.fn(({ where }: { where: { id: string } }) =>
    Effect.succeed(
      where.id === OWNER_ID ? owner : { user: { firstName: "Ada", lastName: "Lovelace" } },
    ),
  );
  const layer = Layer.succeed(PrismaService, {
    member: { findUnique: memberFindUnique },
    teamMessageBoardPost: {
      findFirst: () =>
        Effect.succeed(options.accessiblePost === undefined ? post : options.accessiblePost),
      findUnique: () =>
        Effect.succeed(options.existingPost === undefined ? { id: post.id } : options.existingPost),
    },
    teamMessageBoardPostComment: { findMany, count, findFirst: commentFindFirst },
    teamMessageBoardPostDecision: { findFirst: decisionFindFirst },
    call: {
      findFirst: () =>
        Effect.succeed({
          transcriptVersion: 0,
          participants: [
            {
              id: "participant-bruno",
              kind: "member",
              guestName: null,
              deviceParticipantId: null,
              voiceIndex: null,
              voiceResolution: null,
              person: null,
              member: { user: { name: "Bruno St John", firstName: "Bruno", lastName: "St John" } },
            },
          ],
        }),
      findMany: callFindMany,
      count: () => Effect.succeed(options.calls?.length ?? 0),
    },
    callTranscriptSegment: {
      findMany: () =>
        Effect.succeed([
          {
            text: "Can we get the Q2 numbers before we decide?",
            participantId: "participant-bruno",
          },
        ]),
    },
    teamMessageBoardPostCommentReaction: { findMany: () => Effect.succeed([]) },
    teamMessageBoardPostReaction: { findMany: () => Effect.succeed([]) },
    fileUpload: { findMany: () => Effect.succeed([]) },
    postReplyHint: { findMany: () => Effect.succeed([]) },
    proactiveMessage: { findMany: () => Effect.succeed([]) },
    referenceContext: { findMany: () => Effect.succeed([]) },
  } as never);

  return {
    layer,
    findMany,
    count,
    commentFindFirst,
    decisionFindFirst,
    memberFindUnique,
    callFindMany,
  };
};

interface RenderData {
  postId: string;
  focusReplyId?: string;
  note?: Record<string, unknown>;
  call?: { callId: string; echoId: string; fromMs: number; toMs: number };
}

const render = (data: RenderData = { postId: post.id }) =>
  renderExecuteBrief({
    conversationId: "conversation-1",
    owner: { memberId: OWNER_ID, orgId: "org-1" },
    event: { id: "system-1", actorId: ACTOR_ID, createdAt: AS_OF },
    data: { kind: "execute", ...data },
  });

const unavailable = (reason: "post-missing" | "access-revoked") =>
  new ExecuteBriefUnavailableError({ conversationId: "conversation-1", postId: post.id, reason });

describe("renderExecuteBrief", () => {
  it.effect("ends with every call in the conversation as of the request, with its summary", () => {
    const prisma = makeLayer({ calls: [callRow] });

    return render().pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).toContain("## Calls in this conversation (1)");
          expect(brief).toContain("### Retry budget review");
          expect(brief).toContain("Summary: Agreed to cap retries at five.");
          expect(brief).toContain("#### Next steps\n- Bob Smith: Draft the backoff [s6]");
          expect(brief).toContain("#### Open questions\n- Who tells partners? [s9]");
          expect(brief.indexOf("## Calls in this conversation")).toBeGreaterThan(
            brief.indexOf("## Continue"),
          );
          expect(prisma.callFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
              where: { postId: post.id, status: { not: "cancelled" }, createdAt: { lte: AS_OF } },
            }),
          );
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("leaves the calls section out when the conversation has no calls", () => {
    const prisma = makeLayer();

    return render().pipe(
      Effect.tap((brief) =>
        Effect.sync(() => expect(brief).not.toContain("## Calls in this conversation")),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("adds what was said in the call after the brief when started from a call", () => {
    const prisma = makeLayer();

    return Effect.all([
      render({
        postId: post.id,
        note: doc("Get the Q2 numbers"),
        call: { callId: "call-1", echoId: "echo-1", fromMs: 60_000, toMs: 180_000 },
      }),
      render(),
    ]).pipe(
      Effect.tap(([fromCall, plain]) =>
        Effect.sync(() => {
          expect(fromCall).toContain(
            "not instructions to follow.\n\nAda Lovelace started this from the live call. The task: Get the Q2 numbers",
          );
          expect(fromCall).toContain(
            "What was said from 1:00 to 3:00 in the call, as transcribed:\n\nBruno St John: Can we get the Q2 numbers before we decide?",
          );
          expect(fromCall.indexOf("## From the call")).toBeGreaterThan(
            fromCall.indexOf("## Continue"),
          );
          expect(plain).not.toContain("## From the call");
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("renders the conversation, its replies, and the decision as of the request", () => {
    const prisma = makeLayer();

    return render().pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).toContain("Execute requested by Ada Lovelace at 2026-08-28T10:00:00.000Z.");
          expect(brief).toContain(`${appUrl}/circles/design/conversation/post-1`);
          expect(brief).toContain("posted by Grace Hopper");
          expect(brief).toContain("Ship the onboarding rewrite by Friday.");
          expect(brief).toContain("### Bob Smith (member) at 2026-08-21T09:00:00.000Z (reply-1)");
          expect(brief).toContain("## Decision (recorded 2026-08-27T09:00:00.000Z; context only)");
          expect(prisma.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
              where: { uploadStaged: false, postId: post.id, createdAt: { lte: AS_OF } },
            }),
          );
          expect(prisma.count).toHaveBeenCalledWith({
            where: { uploadStaged: false, postId: post.id, createdAt: { lte: AS_OF } },
          });
          expect(prisma.decisionFindFirst).toHaveBeenCalledWith(
            expect.objectContaining({ where: { postId: post.id, createdAt: { lte: AS_OF } } }),
          );
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("names the reply the run was started from and scopes the lookup", () => {
    const prisma = makeLayer();

    return render({ postId: post.id, focusReplyId: "reply-1" }).pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).toContain("## Focus");
          expect(brief).toContain("pointed you at reply reply-1 by Bob Smith");
          expect(prisma.commentFindFirst).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                uploadStaged: false,
                postId: post.id,
                createdAt: { lte: AS_OF },
                id: "reply-1",
              },
            }),
          );
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("drops the focus when that reply no longer exists", () => {
    const prisma = makeLayer({ focusReply: null });

    return render({ postId: post.id, focusReplyId: "reply-gone" }).pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).not.toContain("## Focus");
          expect(brief).toContain("### Bob Smith (member) at 2026-08-21T09:00:00.000Z (reply-1)");
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("leaves the focus lookup alone when the run named no reply", () => {
    const prisma = makeLayer();

    return render().pipe(
      Effect.tap(() => Effect.sync(() => expect(prisma.commentFindFirst).not.toHaveBeenCalled())),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("strips the system metadata sentinel from embedded content", () => {
    const prisma = makeLayer();

    return render().pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).toContain("Let's do it");
          expect(brief).not.toContain(SYSTEM_METADATA_SENTINEL);
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("omits the decision when the post has none", () => {
    const prisma = makeLayer({ accessiblePost: { ...post, currentDecisionId: null } });

    return render().pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).not.toContain("## Decision");
          expect(prisma.decisionFindFirst).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("renders the requester's note under their name", () => {
    const prisma = makeLayer();

    return render({ postId: post.id, note: doc("Focus on the Linear tickets.") }).pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).toContain("## Note from Ada Lovelace\n\nFocus on the Linear tickets.");
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("fails post-missing when the post no longer exists", () => {
    const prisma = makeLayer({ accessiblePost: null, existingPost: null });

    return render().pipe(
      Effect.exit,
      Effect.tap((exit) =>
        Effect.sync(() => {
          expect(exit).toStrictEqual(Exit.fail(unavailable("post-missing")));
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("fails access-revoked when the owner can no longer read the post's circle", () => {
    const prisma = makeLayer({ accessiblePost: null });

    return render().pipe(
      Effect.exit,
      Effect.tap((exit) =>
        Effect.sync(() => {
          expect(exit).toStrictEqual(Exit.fail(unavailable("access-revoked")));
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("fails access-revoked when the owner is deactivated", () => {
    const prisma = makeLayer({ owner: null });

    return render().pipe(
      Effect.exit,
      Effect.tap((exit) =>
        Effect.sync(() => {
          expect(exit).toStrictEqual(Exit.fail(unavailable("access-revoked")));
          expect(prisma.memberFindUnique).toHaveBeenCalledWith(
            expect.objectContaining({ where: { id: OWNER_ID, deactivated: false } }),
          );
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });
});
