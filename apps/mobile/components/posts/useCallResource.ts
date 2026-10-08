import type { JSONContent } from "@tiptap/core";
import type { Resource } from "@/components/posts/postResourceRows";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { REINTERSECT_REFERENCE_LABELS } from "@reintersect/effect/schema/connectorResources";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import {
  callReferenceHeadline,
  callReferenceWhen,
  resourceCallId,
} from "@/components/posts/callResourceMeta";

export const useCallResource = (row: Resource) => {
  const callId = resourceCallId(row.resource);
  const [call, details] = useQuery(callId !== undefined && queries.calls.reference({ callId }));

  if (callId === undefined) return undefined;
  if (call === undefined) {
    return {
      title:
        details.type === "complete"
          ? m.circles_resource_private_reintersect({
              noun: REINTERSECT_REFERENCE_LABELS.call.toLowerCase(),
            })
          : undefined,
      when: undefined,
    };
  }

  return {
    title:
      callReferenceHeadline(call) ??
      (call.title?.trim() ||
        plainTextFromContent(call.post?.title as JSONContent | undefined).trim() ||
        REINTERSECT_REFERENCE_LABELS.call),
    when: callReferenceWhen(call),
  };
};
