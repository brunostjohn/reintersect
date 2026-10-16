import type { ConversationEventSource, EventInstall } from "./types";
import { PrismaService } from "@reintersect/database";
import { chatMessagePath, conversationPath, replyPath } from "@reintersect/effect/schema";
import {
  appReachesCircle,
  loadAppCircleReach,
  recordAppCircleInvitations,
} from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { CREATED_VERSION } from "./constants";
import { loadConversationSource } from "./conversationSource";
import { mentionedAppInstallIds } from "./mentions";
import {
  enqueueAppEvents,
  eventAuthor,
  eventCircle,
  eventText,
  eventTitle,
  projectedText,
  queueAppEvent,
  workspaceLink,
} from "./payloads";
import { hearsMention, loadEventInstalls, receives } from "./subscriptions";

interface MentionInvitationsOptions {
  readonly source: ConversationEventSource;
  readonly installs: ReadonlyArray<EventInstall>;
  readonly mentionedIds: HashSet.HashSet<string>;
}

const recordMentionInvitations = ({ source, installs, mentionedIds }: MentionInvitationsOptions) =>
  recordAppCircleInvitations(
    Array.filterMap(installs, ({ id, kind }) =>
      Option.liftPredicate(
        { installId: id, circleId: source.circle.id },
        () => kind === "Workspace" && HashSet.has(mentionedIds, id),
      ),
    ),
  ).pipe(Effect.when(() => source.author.kind === "member" && !source.circle.external));

const conversationRecipients = Effect.fn("appEvents.conversationRecipients")(function* (
  source: ConversationEventSource,
) {
  const installs = Array.filter(
    yield* loadEventInstalls(source.circle.orgId),
    ({ id }) => id !== source.author.appInstallId,
  );
  const mentionedIds = mentionedAppInstallIds(source.content);

  yield* recordMentionInvitations({ source, installs, mentionedIds });

  const created = Array.filter(
    installs,
    receives(source.kind === "post" ? "post.created" : "reply.created"),
  );
  const mentioned = Array.filter(
    installs,
    (install) => HashSet.has(mentionedIds, install.id) && receives("app.mentioned")(install),
  );
  const reach = yield* loadAppCircleReach(source.circle.id, [...created, ...mentioned]);

  return {
    created: Array.filter(created, appReachesCircle(source.circle, reach)),
    mentioned: Array.filter(mentioned, hearsMention(source.circle, reach)),
  };
});

const sourcePath = (source: ConversationEventSource) =>
  Option.match(
    Option.filter(Option.fromNullable(source.conversationId), () => !source.chatMessage),
    {
      onNone: () => chatMessagePath({ teamSlug: source.circle.slug, messageId: source.id }),
      onSome: (postId) =>
        source.kind === "post"
          ? conversationPath({ teamSlug: source.circle.slug, postId })
          : replyPath({
              teamSlug: source.circle.slug,
              postId,
              replyId: source.id,
              parentReplyId: source.parentReplyId,
            }),
    },
  );

const conversationEvents = Effect.fn("appEvents.conversationEvents")(function* (
  source: ConversationEventSource,
) {
  const recipients = yield* conversationRecipients(source);

  if (
    Array.isEmptyReadonlyArray(recipients.created) &&
    Array.isEmptyReadonlyArray(recipients.mentioned)
  ) {
    return [];
  }

  const title = yield* Effect.transposeMapOption(
    Option.fromNullable(source.conversationTitle),
    (conversationTitle) => Effect.map(projectedText("title", conversationTitle), eventTitle),
  );
  const text = eventText(
    yield* projectedText(source.kind === "post" ? "posts" : "comments", source.content),
  );
  const authored = {
    ...eventCircle(source.circle),
    text,
    author: eventAuthor(source.author),
    url: workspaceLink(source.circle, sourcePath(source)),
    version: CREATED_VERSION,
    createdAt: source.createdAt.toISOString(),
  };
  const created = yield* source.kind === "post"
    ? queueAppEvent({
        installs: recipients.created,
        type: "post.created",
        data: { post: { id: source.id, title: Option.getOrElse(title, () => ""), ...authored } },
      })
    : queueAppEvent({
        installs: recipients.created,
        type: "reply.created",
        data: {
          reply: {
            id: source.id,
            conversationId: source.conversationId,
            conversationTitle: Option.getOrNull(title),
            parentReplyId: source.parentReplyId,
            ...authored,
          },
        },
      });
  const mentioned = yield* queueAppEvent({
    installs: recipients.mentioned,
    type: "app.mentioned",
    data: {
      message: {
        id: source.id,
        conversationId: source.conversationId,
        replyId: source.kind === "reply" ? source.id : null,
        ...authored,
      },
    },
  });

  return [...created, ...mentioned];
});

export const EmitAppConversationEvents = createJob({
  id: "emit-app-conversation-events",
  payload: Schema.Struct({ kind: Schema.Literal("post", "reply"), id: Schema.String }),
  run: Effect.fn("EmitAppConversationEventsJob.run")(function* (ref) {
    const db = yield* PrismaService;

    const source = yield* loadConversationSource(ref);
    const events = yield* Option.match(source, {
      onNone: () => Effect.succeed([]),
      onSome: conversationEvents,
    });

    yield* db
      .$transaction(enqueueAppEvents(events))
      .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(events)));
  }),
});
