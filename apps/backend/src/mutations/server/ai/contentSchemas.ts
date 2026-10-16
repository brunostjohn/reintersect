import {
  containsSystemMetadataSentinel,
  SYSTEM_METADATA_SENTINEL_REJECTION,
} from "@reintersect/effect/utils";
import { INTEGRATION_BLOCK } from "@reintersect/tiptap/isomorphic";
import { getContentStatus, hasNode } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { JsonContentSchema, TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Schema } from "effect";

const userContentIssue = (content: typeof JsonContentSchema.Type) => {
  if (content.type === "poll" || hasNode(content, "poll"))
    return "Polls belong in posts or replies";
  if (content.type === INTEGRATION_BLOCK || hasNode(content, INTEGRATION_BLOCK))
    return "App blocks belong in posts, replies or direct messages";
  return containsSystemMetadataSentinel(content) ? SYSTEM_METADATA_SENTINEL_REJECTION : true;
};

export const AgentUserContentSchema = TiptapContentSchema.pipe(Schema.filter(userContentIssue));

const attachableContentIssue = (content: typeof JsonContentSchema.Type) => {
  const { hasPlaceholder } = getContentStatus(content);
  if (hasPlaceholder) return "Content has placeholder nodes";
  return userContentIssue(content);
};

export const AttachableUserContentSchema = JsonContentSchema.pipe(
  Schema.filter(attachableContentIssue),
);

interface AttachableMessageArgs {
  readonly content: typeof JsonContentSchema.Type;
  readonly attachmentIds?: readonly string[] | undefined;
}

export const requiresContentOrAttachments = ({ content, attachmentIds }: AttachableMessageArgs) =>
  getContentStatus(content).isEmpty && (attachmentIds ?? []).length === 0
    ? "Content is empty"
    : true;
