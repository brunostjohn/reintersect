import type { CircleAgentOutcome } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import type { CircleAgentContext } from "./contextTypes";
import type { UnpromptedClaimedTurn } from "./unpromptedState";
import type { CircleAgentUnpromptedTurnPayload, UnpromptedOrigin } from "./unpromptedTypes";
import { m } from "@reintersect/copy/messages";
import { getMentionedPersonIds, textDocument } from "@reintersect/tiptap/isomorphic";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { Effect, Option, pipe } from "effect";
import { annotateVoiceHeld, withVoice } from "#circleChat/voice/claim";
import { VoiceUnit } from "#circleChat/voice/types";
import { UnpromptedOriginMaterial } from "./contextTypes";
import { captureProactivePosted, captureSharedConversationStarted } from "./unpromptedAnalytics";
import { scheduleUnpromptedFollowUps } from "./unpromptedFollowUps";
import { CircleAgentUnpromptedWrites } from "./unpromptedWrites";

type OverlapAnchor = Extract<
  CircleAgentUnpromptedTurnPayload["anchor"],
  { readonly _tag: "Overlap" }
>;

export interface OverlapCommitOptions {
  readonly turn: UnpromptedClaimedTurn;
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly context: CircleAgentContext;
  readonly origin: Extract<UnpromptedOrigin, { readonly _tag: "Overlap" }>;
  readonly anchor: OverlapAnchor;
  readonly title: string;
  readonly opener: JSONContent;
}

export interface SharedConversationFollowUpsOptions {
  readonly turn: UnpromptedClaimedTurn;
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly anchor: OverlapAnchor;
  readonly opener: JSONContent;
}

export const followUpSharedConversation = Effect.fn("circleAgent.unprompted.followUpOverlap")(
  function* ({ turn, payload, anchor, opener }: SharedConversationFollowUpsOptions) {
    const ids = sharedConversationIds(turn.plannedPostId);

    yield* scheduleUnpromptedFollowUps({
      organizationId: payload.organizationId,
      teamId: anchor.homeTeamId,
      postId: Option.some(turn.plannedPostId),
      messageId: ids.openerMessageId,
      content: opener,
    });
    yield* captureSharedConversationStarted({
      organizationId: payload.organizationId,
      teamId: anchor.homeTeamId,
      postId: turn.plannedPostId,
    });
    yield* captureProactivePosted({
      organizationId: payload.organizationId,
      teamId: anchor.homeTeamId,
      proactiveId: ids.openerProactiveId,
      postId: turn.plannedPostId,
      kind: "overlap",
      lane: "overlap",
      mentionCount: getMentionedPersonIds(opener).length,
      turnId: turn.id,
    });
  },
);

export const commitSharedConversation = Effect.fn("circleAgent.unprompted.commitOverlap")(
  function* ({ turn, payload, context, origin, anchor, title, opener }: OverlapCommitOptions) {
    const writes = yield* CircleAgentUnpromptedWrites;

    const mentionedMemberIds = getMentionedPersonIds(opener);
    const homeCircleName = pipe(
      context.unprompted,
      Option.map((material) => material.origin),
      Option.filter(UnpromptedOriginMaterial.$is("Overlap")),
      Option.map(({ home }) => home.circleName),
      Option.getOrElse(() => context.conversation.circle.name),
    );
    const claim = yield* withVoice({
      units: [
        VoiceUnit.Conversation({ postId: anchor.homePostId }),
        VoiceUnit.Conversation({ postId: anchor.otherPostId }),
      ],
      speaker: "overlap",
      own: { by: "agent_turn", id: turn.id },
      write: writes.openSharedConversation({
        organizationId: payload.organizationId,
        args: {
          organizationId: payload.organizationId,
          homeTeamId: anchor.homeTeamId,
          homePostId: anchor.homePostId,
          otherTeamId: anchor.otherTeamId,
          otherPostId: anchor.otherPostId,
          plannedPostId: turn.plannedPostId,
          title,
          opener,
          mentionedMemberIds,
          turnId: turn.id,
          detectionId: origin.detectionId,
          pointerHome: textDocument(m.circle_chat_machine_proactive_overlap_pointer_here()),
          pointerOther: textDocument(
            m.circle_chat_machine_proactive_overlap_pointer({ circle: homeCircleName }),
          ),
        },
      }),
    });

    if (claim._tag === "VoiceHeld") {
      yield* annotateVoiceHeld(claim);

      return "quiet" satisfies CircleAgentOutcome;
    }

    yield* followUpSharedConversation({ turn, payload, anchor, opener });

    return "answer" satisfies CircleAgentOutcome;
  },
);
