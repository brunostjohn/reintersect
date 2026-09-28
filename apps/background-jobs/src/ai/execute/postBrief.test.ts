import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { memberActorRow } from "#testFixtures/actors";
import { ExecuteBriefUnavailableError } from "./errors";
import { loadPostBrief, PostBriefUnavailableError } from "./postBrief";
import { renderExecuteBrief } from "./renderExecuteBrief";

const AS_OF = new Date("2026-08-28T10:00:00.000Z");
const OWNER_ID = "member-owner";
const ACTOR_ID = "member-actor";
const OWNER = { memberId: OWNER_ID, orgId: "org-1" };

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
    content: doc("Let's do it"),
    createdAt: new Date("2026-08-21T09:00:00.000Z"),
    author: memberActorRow({ id: "member-bob", user: { firstName: "Bob", lastName: "Smith" } }),
  },
];

interface LayerOptions {
  readonly accessiblePost?: typeof post | null;
  readonly owner?: { userId: string } | null;
}

const makeLayer = (options: LayerOptions = {}) => {
  const commentFindFirst = vi.fn(() => Effect.succeed(replies[0]));
  const owner = options.owner === undefined ? { userId: "user-owner" } : options.owner;
  const layer = Layer.succeed(PrismaService, {
    member: {
      findUnique: ({ where }: { where: { id: string } }) =>
        Effect.succeed(
          where.id === OWNER_ID ? owner : { user: { firstName: "Ada", lastName: "Lovelace" } },
        ),
    },
    teamMessageBoardPost: {
      findFirst: () =>
        Effect.succeed(options.accessiblePost === undefined ? post : options.accessiblePost),
      findUnique: () => Effect.succeed({ id: post.id }),
    },
    teamMessageBoardPostComment: {
      findMany: () => Effect.succeed(replies),
      count: () => Effect.succeed(replies.length),
      findFirst: commentFindFirst,
    },
    teamMessageBoardPostDecision: {
      findFirst: () =>
        Effect.succeed({
          titleText: "Rewrite onboarding",
          summaryText: "We rewrite it.",
          createdAt: new Date("2026-08-27T09:00:00.000Z"),
        }),
    },
  } as never);

  return { layer, commentFindFirst };
};

describe("loadPostBrief", () => {
  it.effect("renders the focus reply as the focus", () => {
    const prisma = makeLayer();

    return loadPostBrief({
      owner: OWNER,
      postId: post.id,
      asOf: AS_OF,
      focusReplyId: "reply-1",
      requesterMemberId: ACTOR_ID,
    }).pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).toContain("## Focus");
          expect(brief).toContain("pointed you at reply reply-1 by Bob Smith");
          expect(prisma.commentFindFirst).toHaveBeenCalledWith(
            expect.objectContaining({
              where: { postId: post.id, createdAt: { lte: AS_OF }, id: "reply-1" },
            }),
          );
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("renders the conversation without a note or a focus reply", () => {
    const prisma = makeLayer();

    return loadPostBrief({
      owner: OWNER,
      postId: post.id,
      asOf: AS_OF,
      requesterMemberId: ACTOR_ID,
    }).pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).toContain(`${appUrl}/circles/design/conversation/post-1`);
          expect(brief).toContain("Ship the onboarding rewrite by Friday.");
          expect(brief).toContain("### Reply reply-1 by Bob Smith");
          expect(brief).not.toContain("## Focus");
          expect(brief).not.toContain("## Note from");
          expect(prisma.commentFindFirst).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("matches renderExecuteBrief for the same inputs", () => {
    const prisma = makeLayer();
    const note = doc("Focus on the Linear tickets.");

    return Effect.all([
      loadPostBrief({
        owner: OWNER,
        postId: post.id,
        asOf: AS_OF,
        focusReplyId: "reply-1",
        note,
        requesterMemberId: ACTOR_ID,
      }),
      renderExecuteBrief({
        conversationId: "conversation-1",
        owner: OWNER,
        event: { id: "system-1", actorId: ACTOR_ID, createdAt: AS_OF },
        data: { kind: "execute", postId: post.id, focusReplyId: "reply-1", note },
      }),
    ]).pipe(
      Effect.tap(([loaded, rendered]) => Effect.sync(() => expect(loaded).toBe(rendered))),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("fails access-revoked when the owner cannot read the post's circle", () => {
    const prisma = makeLayer({ accessiblePost: null });

    return Effect.all([
      Effect.exit(
        loadPostBrief({ owner: OWNER, postId: post.id, asOf: AS_OF, requesterMemberId: ACTOR_ID }),
      ),
      Effect.exit(
        renderExecuteBrief({
          conversationId: "conversation-1",
          owner: OWNER,
          event: { id: "system-1", actorId: ACTOR_ID, createdAt: AS_OF },
          data: { kind: "execute", postId: post.id },
        }),
      ),
    ]).pipe(
      Effect.tap(([loaded, rendered]) =>
        Effect.sync(() => {
          expect(loaded).toStrictEqual(
            Exit.fail(new PostBriefUnavailableError({ postId: post.id, reason: "access-revoked" })),
          );
          expect(rendered).toStrictEqual(
            Exit.fail(
              new ExecuteBriefUnavailableError({
                conversationId: "conversation-1",
                postId: post.id,
                reason: "access-revoked",
              }),
            ),
          );
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("fails access-revoked when the owner is deactivated", () => {
    const prisma = makeLayer({ owner: null });

    return loadPostBrief({
      owner: OWNER,
      postId: post.id,
      asOf: AS_OF,
      requesterMemberId: ACTOR_ID,
    }).pipe(
      Effect.exit,
      Effect.tap((exit) =>
        Effect.sync(() => {
          expect(exit).toStrictEqual(
            Exit.fail(new PostBriefUnavailableError({ postId: post.id, reason: "access-revoked" })),
          );
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });
});
