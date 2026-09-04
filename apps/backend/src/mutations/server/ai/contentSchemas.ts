import {
  containsSystemMetadataSentinel,
  SYSTEM_METADATA_SENTINEL_REJECTION,
} from "@reintersect/effect/utils";
import { getContentStatus } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { JsonContentSchema, TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Schema } from "effect";

const rejectSystemMetadata = (content: typeof JsonContentSchema.Type) =>
  containsSystemMetadataSentinel(content) ? SYSTEM_METADATA_SENTINEL_REJECTION : true;

export const AgentUserContentSchema = TiptapContentSchema.pipe(Schema.filter(rejectSystemMetadata));

const attachableContentIssue = (content: typeof JsonContentSchema.Type) => {
  const { hasPlaceholder } = getContentStatus(content);
  if (hasPlaceholder) return "Content has placeholder nodes";
  return rejectSystemMetadata(content);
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
