import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { accessibleNarrowedAgentConversation } from "#helpers/index";

export const fileQueries = {
  byId: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) => {
    const conversationAccess = accessibleNarrowedAgentConversation(ctx);

    return builder.fileUpload
      .where("id", "=", id)
      .where("status", "=", "Uploaded")
      .where(({ exists, or }) =>
        or(
          exists("agentConversation", conversationAccess, { flip: false }),
          exists(
            "agentConversationAttachment",
            (attachment) =>
              attachment.where("fileUploadId", "=", id).where(({ exists: attached, or: either }) =>
                either(
                  attached(
                    "userMessage",
                    (message) =>
                      message.whereExists("conversation", conversationAccess, { flip: false }),
                    { flip: false },
                  ),
                  attached(
                    "assistantMessage",
                    (message) =>
                      message.whereExists("conversation", conversationAccess, { flip: false }),
                    { flip: false },
                  ),
                ),
              ),
            { flip: false },
          ),
        ),
      )
      .related("agentConversationAttachment", (attachment) =>
        attachment.related("userMessage").related("assistantMessage"),
      )
      .one();
  }),
};
