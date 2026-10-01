import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { MemoryAttachment } from "#memory/sourceAttachments";
import { Array, Duration, Effect, HashMap, Option, Schedule } from "effect";
import { assetMediaCategory } from "#assets/assetDocument";
import {
  attachmentPending,
  loadPostAttachments,
  MEMORY_MESSAGE_ATTACHMENTS_MAX,
  renderAttachmentBlock,
} from "#memory/sourceAttachments";

export const DECISION_ATTACHMENT_MAX_REREADS = 5;
export const DECISION_ATTACHMENT_RETRY_DELAY = Duration.seconds(2);
export const DECISION_ATTACHMENT_RETRY_JITTER = { min: 0.8, max: 1.2 };

interface DecisionAttachmentMessage {
  readonly id: string;
  readonly content: Prisma.JsonValue;
}

interface LoadDecisionAttachmentContextsOptions {
  readonly organizationId: string;
  readonly post: DecisionAttachmentMessage;
  readonly comments: ReadonlyArray<DecisionAttachmentMessage>;
}

export const loadDecisionAttachmentContexts = Effect.fn("decision.loadAttachmentContexts")(
  function* ({ organizationId, post, comments }: LoadDecisionAttachmentContextsOptions) {
    const contents = [
      {
        content: post.content as JSONContent,
        key: post.id,
        location: "Post" as const,
        locationId: post.id,
      },
      ...Array.map(comments, (comment) => ({
        content: comment.content as JSONContent,
        key: comment.id,
        location: "Comment" as const,
        locationId: comment.id,
      })),
    ];
    const attachments = yield* loadPostAttachments({ organizationId, contents }).pipe(
      Effect.map(
        HashMap.map((items) =>
          Array.take(
            Array.filter(items, (attachment) => assetMediaCategory(attachment) !== "video"),
            MEMORY_MESSAGE_ATTACHMENTS_MAX,
          ),
        ),
      ),
      Effect.repeat(
        Schedule.recurWhile((loaded: HashMap.HashMap<string, ReadonlyArray<MemoryAttachment>>) =>
          HashMap.some(loaded, Array.some(attachmentPending)),
        ).pipe(
          Schedule.intersect(Schedule.recurs(DECISION_ATTACHMENT_MAX_REREADS)),
          Schedule.addDelay(() => DECISION_ATTACHMENT_RETRY_DELAY),
          Schedule.jitteredWith(DECISION_ATTACHMENT_RETRY_JITTER),
          Schedule.map(([loaded]) => loaded),
        ),
      ),
    );

    yield* Effect.annotateCurrentSpan({
      "decision.attachments.pending": HashMap.some(attachments, Array.some(attachmentPending)),
    });

    return HashMap.fromIterable(
      Array.filterMap(attachments, ([key, items]) => {
        const attachmentContext = renderAttachmentBlock(items);

        return attachmentContext === ""
          ? Option.none()
          : Option.some([key, { attachmentContext }] as const);
      }),
    );
  },
);
