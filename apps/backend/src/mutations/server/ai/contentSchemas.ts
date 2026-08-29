import {
  containsSystemMetadataSentinel,
  SYSTEM_METADATA_SENTINEL_REJECTION,
} from "@reintersect/effect/utils";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Schema } from "effect";

export const AgentUserContentSchema = TiptapContentSchema.pipe(
  Schema.filter((content) =>
    containsSystemMetadataSentinel(content) ? SYSTEM_METADATA_SENTINEL_REJECTION : true,
  ),
);
