import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { accessibleAgentConversation } from "#helpers/index";

export const fileQueries = {
  byId: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) => {
    const conversationAccess = accessibleAgentConversation(ctx);

    return builder.fileUpload
      .where("id", "=", id)
      .where("status", "=", "Uploaded")
      .where(({ exists, or }) =>
        or(
          exists("agentConversation", conversationAccess),
          exists(
            "agentConversationAttachment",
            (attachment) =>
              attachment.where("fileUploadId", "=", id).where(({ exists: attached, or: either }) =>
                either(
                  attached("userMessage", (message) =>
                    message.whereExists("conversation", conversationAccess),
                  ),
                  attached("assistantMessage", (message) =>
                    message.whereExists("conversation", conversationAccess),
                  ),
                ),
              ),
            { scalar: true },
          ),
        ),
      )
      .related("agentConversationAttachment", (attachment) =>
        attachment.related("userMessage").related("assistantMessage"),
      )
      .one();
  }),
};
