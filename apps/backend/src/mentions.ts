import type { JSONContent } from "@tiptap/core";
import { MAX_MENTION_RECIPIENTS } from "@reintersect/background-jobs";
import { getMentionedPersonIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, pipe } from "effect";

export const getMentionNotificationRecipientIds = (...contents: JSONContent[]) =>
  pipe(getMentionedPersonIds(...contents), Array.take(MAX_MENTION_RECIPIENTS));
