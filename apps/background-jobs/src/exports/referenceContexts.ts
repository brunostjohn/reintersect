import type { JSONContent } from "@tiptap/core";
import type { ReferenceContextKeyOptions } from "#exports/memorySync";
import { appUrl } from "@reintersect/effect/utils";
import { getReferenceNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, pipe } from "effect";
import {
  REFERENCE_CONTEXT_DELAY_MS,
  REFERENCE_CONTEXT_JOB_OPTIONS,
  referenceContextDeduplication,
} from "#exports/memorySync";
import { referenceLink } from "#memory/referenceLink";

export const referenceContextJob = (options: ReferenceContextKeyOptions) => ({
  payload: {
    postId: options.postId,
    commentId: options.commentId,
    externalRef: options.externalRef,
  },
  ...REFERENCE_CONTEXT_JOB_OPTIONS,
  delay: REFERENCE_CONTEXT_DELAY_MS,
  deduplication: referenceContextDeduplication(options),
});

export const referenceBlockRefs = (content: JSONContent) =>
  pipe(
    getReferenceNodes(content),
    Array.filter(({ form }) => form === "block"),
    Array.filterMap(({ url }) => referenceLink({ appOrigins: [appUrl], form: "block", url })),
    Array.map(({ externalRef }) => externalRef),
    Array.dedupe,
  );
