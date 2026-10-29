import type { StoryOp } from "#stories/write/contract";
import type { StoryEvidenceEntry, StoryInlineLink, StoryPassContext } from "#stories/write/types";
import { PrismaService } from "@reintersect/database";
import {
  conversationSourceKey,
  formatDecisionPermalinkHash,
  getCallPermalink,
  getConversationPermalink,
  parseReintersectCallRef,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { ExternalReferenceAttrsSchema, personMentionNode } from "@reintersect/tiptap/isomorphic";
import { StoryNodeJsonSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, Option, pipe, Record, Schema, String } from "effect";
import { whenAny } from "#stories/assign/rows";
import { loadMemberNames, UNNAMED_PERSON } from "#stories/write/labels";
import { storyOpSentences } from "#stories/write/ops";

const CONVERSATION_KEY_PREFIX = conversationSourceKey("");

const FIRST_NAME_MIN_LENGTH = 3;

interface LinkTarget {
  readonly keys: ReadonlyArray<string>;
  readonly id: string;
}

interface ReferenceOptions {
  readonly keys: ReadonlyArray<string>;
  readonly identifier: string;
  readonly url: string;
  readonly title: string;
}

const storyNode = (value: unknown) => Schema.decodeUnknownOption(StoryNodeJsonSchema)(value);

const referenceLink = ({ keys, identifier, url, title }: ReferenceOptions) =>
  pipe(
    Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)({
      provider: "reintersect",
      identifier,
      url,
      title,
    }),
    Option.flatMap((attrs) => storyNode({ type: "externalReference", attrs })),
    Option.filter(() => String.isNonEmpty(title.trim())),
    Option.map((node): StoryInlineLink => ({ keys, text: title.trim(), matchCase: false, node })),
  );

const postIdOf = ({ sourceKey }: StoryEvidenceEntry) =>
  Option.map(
    Option.liftPredicate(sourceKey, (key) => key.startsWith(CONVERSATION_KEY_PREFIX)),
    (key) => key.slice(CONVERSATION_KEY_PREFIX.length),
  );

const decisionIdOf = ({ kind, provenance }: StoryEvidenceEntry) =>
  Option.liftPredicate(provenance.ref, () => kind === "decision" && provenance.kind === "decision");

const callIdOf = ({ provenance }: StoryEvidenceEntry) =>
  provenance.kind === "resource" && provenance.provider === "reintersect"
    ? Option.flatMap(parseReintersectCallRef(provenance.ref), Option.fromNullable)
    : Option.none<string>();

const targetsOf = (
  entries: ReadonlyArray<StoryEvidenceEntry>,
  idOf: (entry: StoryEvidenceEntry) => Option.Option<string>,
) =>
  pipe(
    Array.filterMap(entries, (entry) => Option.map(idOf(entry), (id) => ({ id, key: entry.key }))),
    Array.groupBy(({ id }) => id),
    Record.toEntries,
    Array.map(([id, members]): LinkTarget => ({ id, keys: Array.map(members, ({ key }) => key) })),
  );

const memberLinks = (names: ReadonlyMap<string, string>, targets: ReadonlyArray<LinkTarget>) => {
  const named = Array.filterMap(targets, (target) =>
    Option.map(
      Option.filter(Option.fromNullable(names.get(target.id)), (name) => name !== UNNAMED_PERSON),
      (name) => ({ target, name, first: Array.headNonEmpty(String.split(name.trim(), " ")) }),
    ),
  );
  const firstNames = Array.map(named, ({ first }) => first);

  return Array.flatMap(named, ({ target, name, first }) =>
    Option.match(storyNode(personMentionNode(target.id, name)), {
      onNone: () => Array.empty<StoryInlineLink>(),
      onSome: (node): ReadonlyArray<StoryInlineLink> => [
        { keys: target.keys, text: name, matchCase: true, node },
        ...(first !== name &&
        first.length >= FIRST_NAME_MIN_LENGTH &&
        Array.filter(firstNames, (each) => each === first).length === 1
          ? [{ keys: target.keys, text: first, matchCase: true, node }]
          : []),
      ],
    }),
  );
};

export interface LoadInlineLinksOptions {
  readonly organizationId: string;
  readonly ctx: StoryPassContext;
  readonly ops: ReadonlyArray<StoryOp>;
}

export const loadInlineLinks = Effect.fn("stories.write.inlineLinks")(function* ({
  organizationId,
  ctx,
  ops,
}: LoadInlineLinksOptions) {
  const db = yield* PrismaService;

  const cited = Array.filterMap(
    Array.dedupe(
      Array.flatMap(ops, (op) => Array.flatMap(storyOpSentences(op), ({ cite }) => cite)),
    ),
    (key) => Option.fromNullable(ctx.evidence.get(key)),
  );
  const conversations = targetsOf(cited, postIdOf);
  const decisions = targetsOf(cited, decisionIdOf);
  const calls = targetsOf(cited, callIdOf);
  const authors = targetsOf(cited, ({ authorMemberId }) => Option.fromNullable(authorMemberId));
  const postIds = Array.map(conversations, ({ id }) => id);
  const decisionIds = Array.map(decisions, ({ id }) => id);
  const callIds = Array.map(calls, ({ id }) => id);

  const posts = yield* whenAny(
    postIds,
    db.teamMessageBoardPost.findMany({
      where: { id: { in: postIds }, team: { orgId: organizationId } },
      select: { id: true, team: { select: { slug: true } }, card: { select: { titleText: true } } },
    }),
  );
  const decisionRows = yield* whenAny(
    decisionIds,
    db.teamMessageBoardPostDecision.findMany({
      where: { id: { in: decisionIds }, post: { team: { orgId: organizationId } } },
      select: {
        id: true,
        titleText: true,
        postId: true,
        post: { select: { team: { select: { slug: true } } } },
      },
    }),
  );
  const callRows = yield* whenAny(
    callIds,
    db.call.findMany({
      where: { id: { in: callIds }, organizationId, postId: { not: null } },
      select: {
        id: true,
        title: true,
        postId: true,
        post: { select: { team: { select: { slug: true } } } },
      },
    }),
  );
  const names = yield* loadMemberNames({
    organizationId,
    memberIds: Array.map(authors, ({ id }) => id),
  });

  const keysOf = (targets: ReadonlyArray<LinkTarget>, id: string) =>
    Option.getOrElse(
      Option.map(
        Array.findFirst(targets, (target) => target.id === id),
        ({ keys }) => keys,
      ),
      () => Array.empty<string>(),
    );
  const conversationUrl = (postId: string, teamSlug: string) =>
    getConversationPermalink({ origin: appUrl, postId, teamSlug });

  return [
    ...Array.filterMap(posts, ({ id, team, card }) =>
      referenceLink({
        keys: keysOf(conversations, id),
        identifier: `post:${id}`,
        url: conversationUrl(id, team.slug),
        title: card?.titleText ?? "",
      }),
    ),
    ...Array.filterMap(decisionRows, ({ id, titleText, postId, post }) =>
      referenceLink({
        keys: keysOf(decisions, id),
        identifier: `decision:${id}`,
        url: `${conversationUrl(postId, post.team.slug)}${formatDecisionPermalinkHash(id)}`,
        title: titleText,
      }),
    ),
    ...Array.filterMap(callRows, ({ id, title, postId, post }) =>
      Option.flatMap(
        Option.all({
          postId: Option.fromNullable(postId),
          teamSlug: Option.fromNullable(post?.team.slug),
        }),
        (located) =>
          referenceLink({
            keys: keysOf(calls, id),
            identifier: `call:${id}`,
            url: getCallPermalink({ origin: appUrl, callId: id, ...located }),
            title: title ?? "",
          }),
      ),
    ),
    ...memberLinks(names, authors),
  ];
});
