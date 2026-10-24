import type { RunSteerMessage, RunSteerTarget } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { deterministicUlid } from "@reintersect/database/ulid";
import { documentNode, paragraphNode } from "@reintersect/tiptap/isomorphic";
import { Clock, Effect, Option } from "effect";
import { runSteerNoteLine } from "#circleAgent/copy";
import { postProactiveWrite } from "#circleAgent/unpromptedWrites";
import { withVoice } from "#circleChat/voice/claim";
import { VoiceUnit } from "#circleChat/voice/types";

export const RUN_STEER_SPEAKER = "run_steer";

export interface RunSteerNoteOptions {
  readonly target: RunSteerTarget;
  readonly message: RunSteerMessage;
}

export const runSteerNoteContent = ({ target, message }: RunSteerNoteOptions) =>
  documentNode([
    paragraphNode(
      runSteerNoteLine({
        task: target.task,
        link: target.link,
        teammate: Option.liftPredicate(
          message.authorName,
          () => message.authorMemberId !== target.ownerMemberId,
        ),
      }),
    ),
  ]);

export const leaveRunSteerNote = Effect.fn("circleChat.runSteer.note")(function* ({
  target,
  message,
}: RunSteerNoteOptions) {
  const now = yield* Clock.currentTimeMillis;

  if (target.circle.kind !== "chat") return false;

  const messageId = createId();
  const claim = yield* withVoice({
    units: [VoiceUnit.Message({ messageId: message.id })],
    speaker: RUN_STEER_SPEAKER,
    write: postProactiveWrite({
      organizationId: target.circle.organizationId,
      args: {
        teamId: target.circle.teamId,
        proactiveId: createId(),
        messageId,
        entryId: deterministicUlid(now, messageId),
        createdAt: now,
        content: runSteerNoteContent({ target, message }),
        kind: "run_steer",
        postId: target.postId,
        decisionId: null,
        relatedPostId: null,
        citations: [message.id],
        anchorMessageId: message.id,
        mentionedMemberIds: [],
      },
    }),
  });

  yield* Effect.annotateCurrentSpan({ "circle_chat.run_steer.note": claim._tag });

  return claim._tag === "VoiceSpoke";
});
