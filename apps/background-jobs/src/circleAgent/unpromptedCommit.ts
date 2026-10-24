import type { CircleAgentOutcome } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type { CircleAgentContext } from "./contextTypes";
import type { UnpromptedClaimedTurn } from "./unpromptedState";
import type { CircleAgentUnpromptedTurnPayload, UnpromptedOrigin } from "./unpromptedTypes";
import { deterministicUlid } from "@reintersect/database/ulid";
import { getMentionedPersonIds } from "@reintersect/tiptap/isomorphic";
import { PROACTIVE_CITATIONS_MAX } from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Option } from "effect";
import { annotateVoiceHeld, withVoice } from "#circleChat/voice/claim";
import { VoiceUnit } from "#circleChat/voice/types";
import { agentReplyDocument, circleAgentReplyRoom } from "./document";
import { circleAgentModeTraits } from "./modes";
import { limitPersonMentions, MAX_REPLY_MENTIONS } from "./replyMentions";
import { proactivePostAllowed } from "./unpromptedBudget";
import { followUpChatMessage, followUpProactivePost } from "./unpromptedFollowUps";
import { committed } from "./unpromptedTypes";
import { CircleAgentUnpromptedWrites } from "./unpromptedWrites";

export interface UnpromptedDocumentOptions {
  readonly markdown: string;
  readonly context: CircleAgentContext;
  readonly trigger: UnpromptedClaimedTurn["trigger"];
}

export const unpromptedDocument = Effect.fn("circleAgent.unprompted.document")(function* ({
  markdown,
  context,
  trigger,
}: UnpromptedDocumentOptions) {
  const document = yield* agentReplyDocument({
    markdown: Option.some(markdown),
    block: Option.none(),
    footer: [],
    room: circleAgentReplyRoom(context),
  });
  const mentionable = Option.match(context.unprompted, {
    onNone: () => [],
    onSome: ({ mentionable: people }) => Array.map(people, ({ memberId }) => memberId),
  });

  return limitPersonMentions(document, {
    allowedMemberIds: mentionable,
    cap: Option.getOrElse(circleAgentModeTraits(trigger).mentionCap, () => MAX_REPLY_MENTIONS),
  });
});

interface ThreadCommitOptions {
  readonly turn: UnpromptedClaimedTurn;
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly context: CircleAgentContext;
  readonly origin: Extract<UnpromptedOrigin, { readonly _tag: "Proactive" }>;
  readonly postId: string;
  readonly anchorMessageId: Option.Option<string>;
  readonly content: JSONContent;
}

export const commitProactivePost = Effect.fn("circleAgent.unprompted.commitProactive")(function* ({
  turn,
  payload,
  context,
  origin,
  postId,
  anchorMessageId,
  content,
}: ThreadCommitOptions) {
  const writes = yield* CircleAgentUnpromptedWrites;

  const now = yield* Clock.currentTimeMillis;
  const mentionedMemberIds = getMentionedPersonIds(content);
  const citations = Option.match(context.unprompted, {
    onNone: () => [],
    onSome: (material) => Array.take(material.citations, PROACTIVE_CITATIONS_MAX),
  });
  const post = writes.postProactive({
    organizationId: payload.organizationId,
    args: {
      teamId: payload.circleId,
      proactiveId: turn.proactiveId,
      messageId: turn.messageId,
      entryId: deterministicUlid(now, turn.messageId),
      createdAt: now,
      content,
      kind: origin.scene,
      postId,
      decisionId: null,
      relatedPostId: null,
      citations,
      anchorMessageId: Option.getOrUndefined(anchorMessageId),
      turnId: turn.id,
      mentionedMemberIds,
    },
  });
  const budgeted = proactivePostAllowed({
    organizationId: payload.organizationId,
    teamId: payload.circleId,
    postId,
    mentionedMemberIds,
  });
  const claim = yield* withVoice({
    units: [
      VoiceUnit.Conversation({ postId }),
      ...Option.toArray(
        Option.map(anchorMessageId, (messageId) => VoiceUnit.Message({ messageId })),
      ),
    ],
    speaker: "ambient",
    own: { by: "agent_turn", id: turn.id },
    write: Effect.if(budgeted, {
      onTrue: () => Effect.as(post, true),
      onFalse: () => Effect.succeed(false),
    }),
  });

  if (claim._tag === "VoiceHeld") {
    yield* annotateVoiceHeld(claim);

    return committed("quiet");
  }

  if (!claim.value) return committed("quiet", Option.some("budget"));

  yield* followUpProactivePost({ turn, payload, origin, postId, content });

  return committed("answer");
});

interface ChatMessageCommitOptions {
  readonly turn: UnpromptedClaimedTurn;
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly teamId: string;
  readonly content: JSONContent;
}

export const commitUnpromptedChatMessage = Effect.fn("circleAgent.unprompted.commitMessage")(
  function* ({ turn, payload, teamId, content }: ChatMessageCommitOptions) {
    const writes = yield* CircleAgentUnpromptedWrites;

    yield* writes.postChatMessage({
      organizationId: payload.organizationId,
      args: { teamId, messageId: turn.messageId, content, turnId: turn.id },
    });
    yield* followUpChatMessage({ turn, payload, teamId, content });

    return "answer" as const satisfies CircleAgentOutcome;
  },
);
