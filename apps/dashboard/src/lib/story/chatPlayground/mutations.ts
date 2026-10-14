// i18n-ignore-file: storybook playground
import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
import type { MutationScope } from "./localCorrections";
import type { LocalEdits, LocalMessage } from "./placement";
import { ConversationPhaseSchema } from "@reintersect/effect/schema";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Match, Option, Schema } from "effect";
import { conversationOfPost } from "./chatRowFixtures";
import {
  dismissProactive,
  mergeConversations,
  moveMessages,
  renameConversation,
  splitConversation,
  startConversation,
  unmergeConversation,
} from "./localCorrections";

const SendArgs = Schema.Struct({
  id: Schema.String,
  content: Schema.Unknown,
  postId: Schema.optional(Schema.String),
  replyToMessageId: Schema.optional(Schema.String),
});

const StatusArgs = Schema.Struct({ postId: Schema.String, phase: ConversationPhaseSchema });

const PostArgs = Schema.Struct({ postId: Schema.String });

const ReactionArgs = Schema.Struct({ emoji: Schema.String, commentId: Schema.String });

const decodeContent = Schema.decodeUnknownOption(JsonContentSchema);

const send = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(SendArgs)(args), {
    onNone: () => scope.local,
    onSome: ({ id, content, postId, replyToMessageId }): LocalEdits => {
      const message: LocalMessage = {
        id,
        atMs: scope.atMs,
        personId: scope.viewer,
        text: plainTextFromContent(Option.getOrUndefined(decodeContent(content))),
        conversation: postId === undefined ? null : conversationOfPost(postId),
        filing: postId === undefined ? "pending" : "explicit",
        replyToId: replyToMessageId ?? null,
      };

      return { ...scope.local, sent: [...scope.local.sent, message] };
    },
  });

const setStatus = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(StatusArgs)(args), {
    onNone: () => scope.local,
    onSome: ({ postId, phase }): LocalEdits => ({
      ...scope.local,
      statuses: new Map([
        ...scope.local.statuses,
        [conversationOfPost(postId), { phase, atMs: scope.atMs }],
      ]),
    }),
  });

const dismissAgreed = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(PostArgs)(args), {
    onNone: () => scope.local,
    onSome: ({ postId }): LocalEdits => ({
      ...scope.local,
      dismissed: new Set([...scope.local.dismissed, postId]),
    }),
  });

const confirmAgreed = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(PostArgs)(args), {
    onNone: () => scope.local,
    onSome: ({ postId }) => setStatus(scope, { postId, phase: "decided" }),
  });

const react = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(ReactionArgs)(args), {
    onNone: () => scope.local,
    onSome: ({ emoji, commentId }): LocalEdits => ({
      ...scope.local,
      reactions: [
        ...scope.local.reactions,
        { messageId: commentId, personId: scope.viewer, emoji },
      ],
    }),
  });

const unreact = (scope: MutationScope, args: unknown) =>
  Option.match(Schema.decodeUnknownOption(ReactionArgs)(args), {
    onNone: () => scope.local,
    onSome: ({ emoji, commentId }): LocalEdits => ({
      ...scope.local,
      reactions: Array.filter(
        scope.local.reactions,
        (reaction) =>
          !(
            reaction.messageId === commentId &&
            reaction.emoji === emoji &&
            reaction.personId === scope.viewer
          ),
      ),
    }),
  });

export const applyMutation = (scope: MutationScope, { mutatorName, args }: StoryZeroMutation) =>
  Match.value(mutatorName).pipe(
    Match.when("circleChat.send", () => send(scope, args)),
    Match.when("circleChat.moveMessages", () => moveMessages(scope, args)),
    Match.when("circleChat.startConversation", () => startConversation(scope, args)),
    Match.when("circleChat.splitConversation", () => splitConversation(scope, args)),
    Match.when("circleChat.mergeConversations", () => mergeConversations(scope, args)),
    Match.when("circleChat.unmergeConversation", () => unmergeConversation(scope, args)),
    Match.when("circleChat.renameConversation", () => renameConversation(scope, args)),
    Match.when("circleChat.dismissProactive", () => dismissProactive(scope, args)),
    Match.when("circleChat.setStatus", () => setStatus(scope, args)),
    Match.when("circleChat.dismissAgreed", () => dismissAgreed(scope, args)),
    Match.when("circleChat.confirmAgreed", () => confirmAgreed(scope, args)),
    Match.when("commentReaction.create", () => react(scope, args)),
    Match.when("commentReaction.delete", () => unreact(scope, args)),
    Match.orElse(() => scope.local),
  );
