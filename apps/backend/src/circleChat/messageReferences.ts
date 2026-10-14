import type { JSONContent } from "@tiptap/core";
import {
  BackgroundJobs,
  CHAT_MESSAGE_REFERENCES_JOB,
  chatMessageReferencesJob,
} from "@reintersect/background-jobs";
import { getLinkHrefs, getReferenceNodes } from "@reintersect/tiptap/isomorphic";
import { Array, Effect } from "effect";

export const holdsReferences = (content: JSONContent) =>
  Array.isNonEmptyArray(getLinkHrefs(content)) ||
  Array.isNonEmptyReadonlyArray(getReferenceNodes(content));

export const scheduleChatMessageReferences = Effect.fn("circleChat.scheduleMessageReferences")(
  function* (messageId: string) {
    const schedule = yield* BackgroundJobs;

    yield* schedule(CHAT_MESSAGE_REFERENCES_JOB, chatMessageReferencesJob(messageId));
  },
  (effect, messageId) =>
    effect.pipe(
      Effect.catchTags({
        AddJobError: (cause) =>
          Effect.logError("Failed to schedule chat message references", { cause, messageId }),
        GetQueueError: (cause) =>
          Effect.logError("Failed to schedule chat message references", { cause, messageId }),
      }),
    ),
);
