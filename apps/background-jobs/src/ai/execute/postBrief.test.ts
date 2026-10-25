import type { JSONContent } from "@tiptap/core";
import type { withMessageAttachments } from "#ai/messageAttachments";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/database/circleAgent";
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

const doc = (text: string): JSONContent => ({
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
    saidAt: null as Date | null,
    author: memberActorRow({ id: "member-bob", user: { firstName: "Bob", lastName: "Smith" } }),
  },
];

interface SurfacedHintRow {
  readonly replyId: string;
  readonly answer: string;
  readonly citations: ReadonlyArray<unknown>;
}

interface LayerOptions {
  readonly accessiblePost?: typeof post | null;
  readonly owner?: { userId: string } | null;
  readonly replies?: ReadonlyArray<
    (typeof replies)[number] & Parameters<typeof withMessageAttachments>[0]
  >;
  readonly hints?: ReadonlyArray<SurfacedHintRow>;
}

const makeLayer = (options: LayerOptions = {}) => {
  const commentFindFirst = vi.fn(() => Effect.succeed(replies[0]));
  const owner = options.owner === undefined ? { userId: "user-owner" } : options.owner;
  const replyRows = options.replies ?? replies;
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
      findMany: () => Effect.succeed(replyRows),
      count: () => Effect.succeed(replyRows.length),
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
    call: { findMany: () => Effect.succeed([]), count: () => Effect.succeed(0) },
    teamMessageBoardPostCommentReaction: { findMany: () => Effect.succeed([]) },
    teamMessageBoardPostReaction: { findMany: () => Effect.succeed([]) },
    fileUpload: { findMany: () => Effect.succeed([]) },
    postReplyHint: { findMany: () => Effect.succeed(options.hints ?? []) },
    proactiveMessage: { findMany: () => Effect.succeed([]) },
    referenceContext: { findMany: () => Effect.succeed([]) },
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

  it.effect("puts what Reintersect surfaced under a reply right under it, only when asked", () => {
    const prisma = makeLayer({
      hints: [{ replyId: "reply-1", answer: "Bob owns the launch.", citations: [] }],
    });
    const brief = (surfaced: boolean) =>
      loadPostBrief({
        owner: OWNER,
        postId: post.id,
        asOf: AS_OF,
        requesterMemberId: ACTOR_ID,
        surfaced,
      });

    return Effect.all([brief(true), brief(false)]).pipe(
      Effect.tap(([withNotes, without]) =>
        Effect.sync(() => {
          expect(withNotes).toContain(
            `### Bob Smith (member) at 2026-08-21T09:00:00.000Z (reply-1)\nLet's do it\n↳ Reintersect's hint under this message, not the author's words: "Bob owns the launch."`,
          );
          expect(without).not.toContain("↳");
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("dates a reply moved in from a DM by when it was said", () => {
    const prisma = makeLayer({
      replies: [{ ...replies[0], saidAt: new Date("2026-08-14T08:00:00.000Z") }],
    });

    return loadPostBrief({
      owner: OWNER,
      postId: post.id,
      asOf: AS_OF,
      requesterMemberId: ACTOR_ID,
    }).pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).toContain("### Bob Smith (member) at 2026-08-14T08:00:00.000Z (reply-1)");
          expect(brief).not.toContain("at 2026-08-21T09:00:00.000Z");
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
          expect(brief).toContain("### Bob Smith (member) at 2026-08-21T09:00:00.000Z (reply-1)");
          expect(brief).not.toContain("## Focus");
          expect(brief).not.toContain("## Note from");
          expect(prisma.commentFindFirst).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("cites mixed embedded and relational attachments without duplicating assets", () => {
    const prisma = makeLayer({
      replies: [
        {
          ...replies[0],
          content: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Mockups attached" }] },
              { type: "image", attrs: { id: "asset-home", title: "home.png" } },
              { type: "file", attrs: { id: "asset-spec", title: "spec.pdf" } },
            ],
          },
          attachments: [
            { id: "asset-home", fileName: "home.png", mimeType: "image/png" },
            { id: "asset-spec", fileName: "spec.pdf", mimeType: "application/pdf" },
            { id: "asset-demo", fileName: "demo.mp4", mimeType: "video/mp4" },
          ],
        },
      ],
    });

    return loadPostBrief({
      owner: OWNER,
      postId: post.id,
      asOf: AS_OF,
      requesterMemberId: ACTOR_ID,
    }).pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).toContain(
            'Mockups attached\n\n<Image assetId="asset-home" title="home.png" />\n\n<FileDownload attachmentId="asset-spec" label="spec.pdf" />\n\n<Video assetId="asset-demo" title="demo.mp4" />',
          );
          expect(brief.match(/asset-home/g)).toHaveLength(1);
          expect(brief.match(/asset-spec/g)).toHaveLength(1);
        }),
      ),
      Effect.provide(prisma.layer),
    );
  });

  it.effect("keeps relational uploads in an attachment-only focus reply", () => {
    const reply = {
      ...replies[0],
      content: { type: "doc", content: [] },
      attachments: [
        { id: "asset-home", fileName: "home.png", mimeType: "image/png" },
        { id: "asset-demo", fileName: "demo.mp4", mimeType: "video/mp4" },
        { id: "asset-spec", fileName: "spec.pdf", mimeType: "application/pdf" },
      ],
    };
    const prisma = makeLayer({ replies: [reply] });
    prisma.commentFindFirst.mockReturnValue(Effect.succeed(reply));

    return loadPostBrief({
      owner: OWNER,
      postId: post.id,
      asOf: AS_OF,
      focusReplyId: reply.id,
      requesterMemberId: ACTOR_ID,
    }).pipe(
      Effect.tap((brief) =>
        Effect.sync(() => {
          expect(brief).toContain(
            '<Image assetId="asset-home" title="home.png" />\n\n<Video assetId="asset-demo" title="demo.mp4" />\n\n<FileDownload attachmentId="asset-spec" label="spec.pdf" />',
          );
          expect(brief).not.toContain("(no written content)");
          expect(prisma.commentFindFirst).toHaveBeenCalledWith(
            expect.objectContaining({
              select: expect.objectContaining({
                attachments: {
                  where: { status: "Uploaded" },
                  select: { id: true, fileName: true, mimeType: true },
                },
              }),
            }),
          );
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

  it.effect("looks the owner up as a person unless both ids are the agent reader's", () => {
    const memberLookup = vi.fn(() => Effect.succeed(null));
    const layer = Layer.succeed(PrismaService, { member: { findUnique: memberLookup } } as never);

    return loadPostBrief({
      owner: { memberId: CIRCLE_AGENT_ACTOR_ID, orgId: "org-1", userId: "user-owner" },
      postId: post.id,
      asOf: AS_OF,
      requesterMemberId: null,
    }).pipe(
      Effect.exit,
      Effect.tap((exit) =>
        Effect.sync(() => {
          expect(memberLookup).toHaveBeenCalledTimes(1);
          expect(exit).toStrictEqual(
            Exit.fail(new PostBriefUnavailableError({ postId: post.id, reason: "access-revoked" })),
          );
        }),
      ),
      Effect.provide(layer),
    );
  });
});
