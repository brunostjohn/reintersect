import type { CallEchoWire } from "@reintersect/effect/schema/callLive";
import type { CallHit } from "@reintersect/effect/services";
import type { PastCallDetails } from "./echoReads";
import { memorySourceLabel } from "@reintersect/agent-memory";
import { callHitPermalink } from "@reintersect/effect/services";
import { safeText } from "#memory/callTurns";
import { echoIdFor, pastCallCopy } from "./echoCopy";

export interface PastCallEchoOptions {
  readonly callId: string;
  readonly details: PastCallDetails;
  readonly hit: CallHit;
}

export const pastCallEcho = ({ callId, details, hit }: PastCallEchoOptions) => {
  const quote = safeText(hit.snippet);

  return {
    id: echoIdFor({ callId, kind: "pastCall", sourceId: details.callId }),
    kind: "pastCall",
    text: pastCallCopy(details),
    quote: quote === "" ? null : quote,
    permalink: callHitPermalink({
      ...hit,
      callId: details.callId,
      postId: details.postId,
      teamSlug: details.teamSlug,
    }),
    observedAt: details.startedAt,
    sourceLabel: memorySourceLabel({
      sourceKind: "call",
      codingSession: null,
      conversation: null,
      post: null,
      reply: null,
      call: {
        id: details.callId,
        title: details.title,
        post: {
          id: details.postId,
          aiGeneratedTitle: details.aiGeneratedTitle,
          team: { slug: details.teamSlug },
        },
      },
    }),
    memberId: null,
    action: null,
    atMs: null,
  } satisfies CallEchoWire;
};
