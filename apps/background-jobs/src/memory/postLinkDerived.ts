import type { JudgeCandidate, JudgedLink } from "#memory/postLinkJudge";
import type { MemoryLinkCandidate } from "#memory/postLinkScoring";
import type { PostLinkSourcePost } from "#memory/postLinks";
import { PrismaService } from "@reintersect/database";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { bindRelatedResources, clearRelatedResources } from "#memory/connectorRelated";
import { excerptFor, judgePostLinks } from "#memory/postLinkJudge";
import { memoryLinkCandidates } from "#memory/postLinkMemory";
import { SIMILAR_QUERY_CHAR_LIMIT, similarPostCandidates } from "#memory/postLinkSimilar";

const DERIVED_KINDS = ["memory", "similar"] as const;

type DerivedPostLinkKind = (typeof DERIVED_KINDS)[number];

interface ReplaceDerivedLinksOptions {
  readonly kind: DerivedPostLinkKind;
  readonly links: ReadonlyArray<MemoryLinkCandidate | JudgedLink>;
  readonly organizationId: string;
  readonly postId: string;
}

const replaceDerivedLinks = Effect.fn("memory.postLinks.replaceDerived")(function* ({
  kind,
  links,
  organizationId,
  postId,
}: ReplaceDerivedLinksOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.postLink.deleteMany({ where: { fromPostId: postId, kind, dismissedAt: null } });

      if (Array.isEmptyReadonlyArray(links)) return;

      const linkedIds = Array.map(links, ({ postId: toPostId }) => toPostId);
      const taken = yield* db.postLink.findMany({
        where: {
          dismissedAt: null,
          OR: [
            { fromPostId: postId, toPostId: { in: linkedIds } },
            { fromPostId: { in: linkedIds }, toPostId: postId },
          ],
        },
        select: { fromPostId: true, toPostId: true },
        orderBy: [{ fromPostId: "asc" }, { toPostId: "asc" }],
      });
      const linkedAlready = HashSet.fromIterable(
        Array.map(taken, ({ fromPostId, toPostId }) =>
          fromPostId === postId ? toPostId : fromPostId,
        ),
      );
      const fresh = Array.filter(
        links,
        ({ postId: toPostId }) => !HashSet.has(linkedAlready, toPostId),
      );

      if (Array.isEmptyReadonlyArray(fresh)) return;

      yield* db.postLink.createMany({
        data: Array.map(fresh, ({ postId: toPostId, reason, score }) => ({
          organizationId,
          fromPostId: postId,
          toPostId,
          kind,
          reason,
          score,
        })),
        skipDuplicates: true,
      });
    }),
  );
});

interface JudgeCandidatesOptions {
  readonly candidates: ReadonlyArray<{ readonly postId: string; readonly score: number }>;
  readonly organizationId: string;
  readonly source: { readonly excerpt: string; readonly postId: string; readonly title: string };
}

const judgeCandidates = Effect.fn("memory.postLinks.judgeCandidates")(function* (
  options: JudgeCandidatesOptions,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(options.candidates)) {
    return Option.some(Array.empty<JudgedLink>());
  }

  const scores = HashMap.fromIterable(
    Array.map(options.candidates, ({ postId, score }) => [postId, score] as const),
  );
  const rows = yield* db.teamMessageBoardPost.findMany({
    where: {
      id: { in: Array.map(options.candidates, ({ postId }) => postId) },
      team: { orgId: options.organizationId },
    },
    select: { id: true, title: true, content: true },
  });
  const candidates = yield* Effect.forEach(rows, (row) =>
    Effect.gen(function* () {
      const title = yield* convertToPlainText("title", row.title);
      const body = yield* convertToPlainText("posts", row.content);

      return pipe(
        HashMap.get(scores, row.id),
        Option.map(
          (score): JudgeCandidate => ({
            excerpt: excerptFor(body),
            postId: row.id,
            score,
            title: excerptFor(title),
          }),
        ),
      );
    }),
  );

  const judged = Array.getSomes(candidates);

  return yield* judgePostLinks({ candidates: judged, source: options.source }).pipe(
    withDiscordContentPrivacy([
      options.source.postId,
      ...Array.map(judged, ({ postId }) => postId),
    ]),
  );
});

export const bindDerivedPostLinks = Effect.fn("memory.postLinks.derived")(function* (
  post: PostLinkSourcePost,
) {
  const db = yield* PrismaService;

  const organizationId = post.team.orgId;
  const title = excerptFor(yield* convertToPlainText("title", post.title));
  const body = excerptFor(yield* convertToPlainText("posts", post.content));

  if (title.length === 0 && body.length === 0) {
    yield* Effect.forEach(
      DERIVED_KINDS,
      (kind) => replaceDerivedLinks({ kind, links: [], organizationId, postId: post.id }),
      { discard: true },
    );

    return yield* clearRelatedResources(post);
  }

  const linkedEither = yield* db.postLink.findMany({
    where: {
      dismissedAt: null,
      OR: [{ fromPostId: post.id }, { toPostId: post.id }],
      NOT: { fromPostId: post.id, kind: { in: [...DERIVED_KINDS] } },
    },
    select: { fromPostId: true, toPostId: true },
    orderBy: [{ fromPostId: "asc" }, { toPostId: "asc" }],
  });
  const alreadyLinked = HashSet.fromIterable(
    Array.map(linkedEither, ({ fromPostId, toPostId }) =>
      fromPostId === post.id ? toPostId : fromPostId,
    ),
  );
  const memoryLinks = Array.filter(
    yield* memoryLinkCandidates({ organizationId, postId: post.id }),
    ({ postId: candidateId }) => !HashSet.has(alreadyLinked, candidateId),
  );
  const excluded: ReadonlyArray<string> = [
    ...Array.fromIterable(alreadyLinked),
    ...Array.map(memoryLinks, ({ postId: candidateId }) => candidateId),
  ];
  const candidates = yield* similarPostCandidates({
    excluded,
    organizationId,
    postId: post.id,
    queryText: `${title} ${body}`.slice(0, SIMILAR_QUERY_CHAR_LIMIT),
  });
  const similarLinks = yield* Option.match(candidates, {
    onNone: () => Effect.succeedNone,
    onSome: (found) =>
      judgeCandidates({
        candidates: found,
        organizationId,
        source: { excerpt: body, postId: post.id, title },
      }),
  });

  yield* replaceDerivedLinks({
    kind: "memory",
    links: memoryLinks,
    organizationId,
    postId: post.id,
  });
  yield* Option.match(similarLinks, {
    onNone: () =>
      Effect.logWarning("Kept the similar post links from the last run", { postId: post.id }),
    onSome: (links) =>
      replaceDerivedLinks({ kind: "similar", links, organizationId, postId: post.id }),
  });
  yield* bindRelatedResources(post);
});
