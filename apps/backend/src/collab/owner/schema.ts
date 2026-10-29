import { schemaFingerprint } from "@reintersect/story-doc";
import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { Effect } from "effect";

export class StoryCollabSchema extends Effect.Service<StoryCollabSchema>()(
  "@reintersect/backend/collab/StoryCollabSchema",
  {
    sync: () => {
      const schema = getSchema(getBaseExtensions({ type: "story" }));

      return { schema, fingerprint: schemaFingerprint(schema) };
    },
  },
) {}
