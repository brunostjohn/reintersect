import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { Array, Effect, HashMap, Option } from "effect";
import { assetMediaCategory } from "#assets/assetDocument";
import {
  attachmentsFor,
  loadPostAttachments,
  renderAttachmentBlock,
} from "#memory/sourceAttachments";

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
    const attachments = yield* loadPostAttachments({ organizationId, contents });

    return HashMap.fromIterable(
      Array.filterMap(contents, ({ key }) => {
        const attachmentContext = renderAttachmentBlock(
          Array.filter(
            attachmentsFor(attachments, key),
            (attachment) => assetMediaCategory(attachment) !== "video",
          ),
        );

        return attachmentContext === ""
          ? Option.none()
          : Option.some([key, { attachmentContext }] as const);
      }),
    );
  },
);
