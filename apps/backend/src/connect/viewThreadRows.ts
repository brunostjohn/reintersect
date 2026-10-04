import type {
  ConnectViewEventRow,
  ConnectViewReplyRow,
  ConnectViewResources,
} from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ViewContext } from "./viewContext";
import type { ViewThreadEvent } from "./viewThreadWindow";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { connectConversationPath } from "@reintersect/effect/schema";
import { DateTime, Effect, HashMap, Match, Option, pipe } from "effect";
import { wholeItemReactions } from "./viewReactions";
import { viewFileIds } from "./viewResources";
import { optionalDateTime, toViewAuthor, viewTitle } from "./viewSummary";

type ViewThreadReply = NonNullable<ViewThreadEvent["reply"]>;

type ViewFileResources = ConnectViewResources["files"];

interface ToViewReplyRowOptions {
  readonly reply: ViewThreadReply;
  readonly sortPath: string;
  readonly content: JSONContent;
  readonly context: ViewContext;
  readonly files: ViewFileResources;
}

const toViewReplyRow = ({ reply, sortPath, content, context, files }: ToViewReplyRowOptions) =>
  ({
    kind: "reply",
    id: reply.id,
    author: toViewAuthor({ author: reply.author, context }),
    content,
    createdAt: DateTime.unsafeMake(reply.createdAt),
    editedAt: optionalDateTime(reply.editedAt),
    repliesToId: reply.repliesToId,
    reactions: wholeItemReactions(reply.reactions),
    fileIds: viewFileIds({ content, files }),
    sortPath,
    ...Option.match(Option.fromNullable(reply.repliesToId), {
      onNone: () => ({ depth: 0 as const, rootReplyId: reply.id }),
      onSome: (parentId) => ({ depth: 1 as const, rootReplyId: parentId }),
    }),
  }) satisfies ConnectViewReplyRow;

export const threadEventCallId = ({
  callId,
  callMirror,
}: Pick<ViewThreadEvent, "callId" | "callMirror">) =>
  Option.orElse(Option.fromNullable(callId), () =>
    Option.map(Option.fromNullable(callMirror), ({ originCallId }) => originCallId),
  );

interface ToViewEventRowOptions {
  readonly event: ViewThreadEvent;
  readonly context: ViewContext;
}

const toViewEventRow = Effect.fn("connect.view.eventRow")(function* ({
  event,
  context,
}: ToViewEventRowOptions) {
  const base = {
    kind: "event" as const,
    id: event.id,
    sortPath: event.sortPath,
    createdAt: DateTime.unsafeMake(decodeUlidTime(event.id)),
    actor: pipe(
      Option.fromNullable(event.actorMember?.actor),
      Option.orElse(() => Option.fromNullable(event.actor)),
      Option.map((author) => toViewAuthor({ author, context })),
      Option.getOrNull,
    ),
  };

  return yield* Match.value(event.kind).pipe(
    Match.whenOr("postResolved", "postDecisionUpdated", (eventKind) =>
      Effect.succeedSome({
        ...base,
        eventKind,
        decisionId: event.decisionId,
      } satisfies ConnectViewEventRow),
    ),
    Match.when("postMentioned", (eventKind) =>
      Effect.transposeMapOption(Option.fromNullable(event.sourcePost), (source) =>
        Effect.map(
          viewTitle(source),
          (title) =>
            ({
              ...base,
              eventKind,
              source: {
                postId: source.id,
                title,
                viewerPath: connectConversationPath({
                  connectionId: context.connectionId,
                  key: context.key,
                  postId: source.id,
                }),
                replyId: event.sourceCommentId,
              },
            }) satisfies ConnectViewEventRow,
        ),
      ),
    ),
    Match.whenOr("callStarted", "callEnded", "callMoved", (eventKind) =>
      Effect.succeed(
        Option.map(
          threadEventCallId(event),
          (callId) =>
            ({
              ...base,
              eventKind,
              callId,
              callScheduledFor: optionalDateTime(event.callScheduledFor),
            }) satisfies ConnectViewEventRow,
        ),
      ),
    ),
    Match.orElse(() => Effect.succeedNone),
  );
});

export interface ToViewThreadItemOptions {
  readonly event: ViewThreadEvent;
  readonly context: ViewContext;
  readonly contents: HashMap.HashMap<string, JSONContent>;
  readonly files: ViewFileResources;
}

export const toViewThreadItem = Effect.fn("connect.view.threadItem")(function* ({
  event,
  context,
  contents,
  files,
}: ToViewThreadItemOptions) {
  return yield* Option.match(Option.fromNullable(event.reply), {
    onNone: () => toViewEventRow({ event, context }),
    onSome: (reply) =>
      Effect.succeed(
        Option.map(HashMap.get(contents, reply.id), (content) =>
          toViewReplyRow({ reply, sortPath: event.sortPath, content, context, files }),
        ),
      ),
  });
});
