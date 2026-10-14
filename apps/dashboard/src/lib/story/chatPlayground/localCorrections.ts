// i18n-ignore-file: storybook playground
import type { FakeStreamRow } from "./chatRowFixtures";
import type { LocalEdits, LocalMessage } from "./placement";
import { ProactiveFeedbackSchema } from "@reintersect/effect/schema";
import { Array, Option, Schema, String } from "effect";
import { conversationOfPost } from "./chatRowFixtures";

export interface MutationScope {
  readonly local: LocalEdits;
  readonly atMs: number;
  readonly viewer: string;
  readonly scriptId: string;
  readonly stream: ReadonlyArray<FakeStreamRow>;
}

const MoveArgs = Schema.Struct({
  messageIds: Schema.Array(Schema.String),
  toPostId: Schema.NullOr(Schema.String),
});

const StartArgs = Schema.Struct({ messageId: Schema.String, postId: Schema.String });

const SplitArgs = Schema.Struct({
  postId: Schema.String,
  fromMessageId: Schema.String,
  newPostId: Schema.String,
  title: Schema.optional(Schema.String),
});

const MergeArgs = Schema.Struct({ sourcePostId: Schema.String, targetPostId: Schema.String });

const UnmergeArgs = Schema.Struct({
  postId: Schema.String,
  messageIds: Schema.Array(Schema.String),
});

const RenameArgs = Schema.Struct({ postId: Schema.String, title: Schema.String });

const ProactiveArgs = Schema.Struct({
  proactiveId: Schema.String,
  feedback: Schema.optional(ProactiveFeedbackSchema),
  dismiss: Schema.optional(Schema.Boolean),
});

const scriptIdOf = (scope: MutationScope, commentId: string) =>
  String.startsWith(`${scope.scriptId}.`)(commentId)
    ? Option.some(commentId.slice(scope.scriptId.length + 1))
    : Option.none();

interface MoveOptions {
  readonly scope: MutationScope;
  readonly messageIds: ReadonlyArray<string>;
  readonly target: string | null;
}

const moveTo = ({ scope, messageIds, target }: MoveOptions): LocalEdits => {
  const moved = new Set(messageIds);
  const scripted = Array.filterMap(messageIds, (id) => scriptIdOf(scope, id));

  return {
    ...scope.local,
    sent: Array.map(
      scope.local.sent,
      (message): LocalMessage =>
        moved.has(message.id) ? { ...message, conversation: target, filing: "corrected" } : message,
    ),
    moves: new Map([...scope.local.moves, ...Array.map(scripted, (id) => [id, target] as const)]),
  };
};

const messagesFrom = (scope: MutationScope, postId: string, fromMessageId: string) => {
  const filed = Array.filter(scope.stream, (entry) => entry.message?.postId === postId);
  const start = filed.find((entry) => entry.message?.id === fromMessageId)?.id;

  return start === undefined
    ? [fromMessageId]
    : Array.filterMap(filed, (entry) =>
        entry.id >= start ? Option.fromNullable(entry.message?.id) : Option.none(),
      );
};

const withThread = (scope: MutationScope, messageId: string) =>
  Array.findFirst(scope.stream, (entry) => entry.message?.id === messageId).pipe(
    Option.flatMapNullable((entry) => entry.message?.postId),
    Option.match({
      onNone: () => [messageId],
      onSome: (postId) => [
        messageId,
        ...Array.filterMap(scope.stream, ({ message }) =>
          message?.postId === postId && message.replyToMessageId === messageId
            ? Option.some(message.id)
            : Option.none(),
        ),
      ],
    }),
  );

const unchanged = (scope: MutationScope) => () => scope.local;

export const moveMessages = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(MoveArgs)(args), {
    onNone: unchanged(scope),
    onSome: ({ messageIds, toPostId }) =>
      moveTo({
        scope,
        messageIds,
        target: toPostId === null ? null : conversationOfPost(toPostId),
      }),
  });

export const startConversation = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(StartArgs)(args), {
    onNone: unchanged(scope),
    onSome: ({ messageId, postId }) =>
      moveTo({
        scope,
        messageIds: withThread(scope, messageId),
        target: conversationOfPost(postId),
      }),
  });

export const splitConversation = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(SplitArgs)(args), {
    onNone: unchanged(scope),
    onSome: ({ postId, fromMessageId, newPostId, title }): LocalEdits => {
      const target = conversationOfPost(newPostId);
      const moved = moveTo({
        scope,
        messageIds: messagesFrom(scope, postId, fromMessageId),
        target,
      });

      return title === undefined
        ? moved
        : { ...moved, renames: new Map([...moved.renames, [target, title]]) };
    },
  });

export const mergeConversations = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(MergeArgs)(args), {
    onNone: unchanged(scope),
    onSome: ({ sourcePostId, targetPostId }): LocalEdits => {
      const source = conversationOfPost(sourcePostId);
      const target = conversationOfPost(targetPostId);
      const kept = Array.filter(
        Array.fromIterable(scope.local.merges),
        ([from, to]) => from !== source && !(from === target && to === source),
      );

      return { ...scope.local, merges: new Map([...kept, [source, target]]) };
    },
  });

export const unmergeConversation = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(UnmergeArgs)(args), {
    onNone: unchanged(scope),
    onSome: ({ postId, messageIds }) => {
      const source = conversationOfPost(postId);
      const local = {
        ...scope.local,
        merges: new Map(
          Array.filter(Array.fromIterable(scope.local.merges), ([from]) => from !== source),
        ),
      };

      return moveTo({ scope: { ...scope, local }, messageIds, target: source });
    },
  });

export const renameConversation = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(RenameArgs)(args), {
    onNone: unchanged(scope),
    onSome: ({ postId, title }): LocalEdits => ({
      ...scope.local,
      renames: new Map([...scope.local.renames, [conversationOfPost(postId), title]]),
    }),
  });

export const dismissProactive = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(ProactiveArgs)(args), {
    onNone: unchanged(scope),
    onSome: ({ proactiveId, feedback, dismiss }): LocalEdits => {
      const previous = scope.local.proactive.get(proactiveId);
      const next = {
        dismissedAt: dismiss === false ? (previous?.dismissedAt ?? null) : scope.atMs,
        feedback: feedback ?? previous?.feedback ?? null,
      };

      return {
        ...scope.local,
        proactive: new Map([...scope.local.proactive, [proactiveId, next]]),
      };
    },
  });
