import type { ConnectViewResources } from "@reintersect/effect/schema";
import type { MentionAttrs } from "@reintersect/tiptap/isomorphic";
import type { ViewContext } from "./viewContext";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { connectViewMentionKey } from "@reintersect/effect/schema";
import { Array, DateTime, Effect, HashMap, HashSet, Match, Option, Record } from "effect";
import { DbError } from "#errors/index";
import { viewPath } from "./viewPaths";
import { toViewAuthor, viewTitle } from "./viewSummary";
import { visiblePostsWhere, visibleReplyFields } from "./viewVisibility";

type ViewMention = ConnectViewResources["mentions"][string];

const mentionFailure = () => new DbError({ message: "Failed to resolve the shared mentions" });

const conversationTarget = (postId: string) => ({ postId, replyId: null });

export interface LoadViewMentionsOptions {
  readonly context: ViewContext;
  readonly mentions: ReadonlyArray<MentionAttrs>;
}

export const loadViewMentions = Effect.fn("connect.view.mentions")(function* ({
  context,
  mentions,
}: LoadViewMentionsOptions) {
  const db = yield* PrismaService;

  const { circle, connectionId, visibility } = context;

  if (!Array.isNonEmptyReadonlyArray(mentions)) return Record.empty<string, ViewMention>();

  const personIds = Array.dedupe(
    Array.filterMap(mentions, ({ itemType, id }) =>
      Option.liftPredicate(id, () => itemType === "person"),
    ),
  );
  const postIds = Array.dedupe(
    Array.filterMap(mentions, ({ itemType, id }) =>
      Option.liftPredicate(id, () => itemType === "post"),
    ),
  );

  const [people, circleMembers, posts] = yield* Effect.all(
    [
      db.actor.findMany({
        where: {
          OR: [
            { memberId: { in: personIds }, member: { organizationId: circle.orgId } },
            { id: { in: personIds }, kind: "external", sourcePeer: { connectionId } },
          ],
        },
        select: ACTOR_IDENTITY_SELECT,
      }),
      db.teamMember.findMany({
        where: { teamId: circle.id, memberId: { in: personIds } },
        select: { memberId: true },
      }),
      db.teamMessageBoardPost.findMany({
        where: { id: { in: postIds }, ...visiblePostsWhere(visibility) },
        select: {
          id: true,
          title: true,
          aiGeneratedTitle: true,
          createdAt: true,
          author: { select: ACTOR_IDENTITY_SELECT },
          _count: {
            select: {
              comments: {
                where: {
                  event: { is: { kind: "reply" } },
                  ...visibleReplyFields(visibility.until),
                },
              },
            },
          },
        },
      }),
    ],
    { concurrency: 3 },
  ).pipe(Effect.mapError(mentionFailure));
  const titled = yield* Effect.forEach(posts, (post) =>
    Effect.map(viewTitle(post), (title) => [post.id, { post, title }] as const),
  );

  const peopleByMention = HashMap.fromIterable(
    Array.map(people, (actor) => [actor.member?.id ?? actor.id, actor] as const),
  );
  const circleMemberIds = HashSet.fromIterable(
    Array.map(circleMembers, ({ memberId }) => memberId),
  );
  const postsById = HashMap.fromIterable(titled);

  const mentionResource = (attrs: MentionAttrs) =>
    Match.value(attrs).pipe(
      Match.withReturnType<Option.Option<ViewMention>>(),
      Match.when({ itemType: "person" }, ({ id, text }) =>
        Option.some(
          Option.match(HashMap.get(peopleByMention, id), {
            onNone: (): ViewMention => ({ kind: "hidden", label: `@${text ?? ""}` }),
            onSome: (actor): ViewMention => {
              const { name, avatarUrl } = toViewAuthor({ author: actor, context });
              const showsFace = actor.kind === "external" || HashSet.has(circleMemberIds, id);

              return { kind: "person", name, avatarUrl: showsFace ? avatarUrl : null };
            },
          }),
        ),
      ),
      Match.when({ itemType: "post" }, ({ id }) =>
        Option.map(HashMap.get(postsById, id), ({ post, title }) => ({
          kind: "post" as const,
          title,
          viewerPath: viewPath({ context, target: conversationTarget(id) }),
          author: toViewAuthor({ author: post.author, context }),
          replyCount: post._count.comments,
          createdAt: DateTime.unsafeMake(post.createdAt),
        })),
      ),
      Match.when({ itemType: "circle" }, ({ id }) =>
        Option.liftPredicate(
          { kind: "circle" as const, name: circle.name },
          () => id === circle.id,
        ),
      ),
      Match.orElse(() => Option.none()),
    );

  return Record.fromEntries(
    Array.filterMap(mentions, (attrs) =>
      Option.map(
        mentionResource(attrs),
        (resource) => [connectViewMentionKey(attrs), resource] as const,
      ),
    ),
  );
});
