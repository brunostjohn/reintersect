import type { ProvenanceMessageSourceKind, ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import {
  setCitationDataAdapter,
  useCitationDataAdapter,
} from "@reintersect/tiptap-svelte/adapters";
import { Array } from "effect";
import { analytics } from "$lib/analytics";

type StoryCitationSourceKind =
  FrontendAnalyticsEventProperties["story_citation_opened"]["source_kinds"][number];

const MESSAGE_SOURCE_KINDS: Readonly<Record<ProvenanceMessageSourceKind, StoryCitationSourceKind>> =
  {
    post: "conversation",
    reply: "reply",
    resolution_note: "decision",
    chat_message: "chatMessage",
    dm_message: "dmMessage",
    decision: "decision",
    agent_message: "agentMessage",
    coding_session: "codingSession",
  };

const sourceKindOf = (source: ProvenanceSource) => {
  if (source.kind !== "resource") return MESSAGE_SOURCE_KINDS[source.kind];

  return source.provider === "reintersect" ? "call" : "resource";
};

export const storyCitationSourceKinds = (sources: ReadonlyArray<ProvenanceSource>) =>
  Array.dedupe(Array.map(sources, sourceKindOf));

export const provideStoryCitationAnalytics = (storyId: string) => {
  const inherited = useCitationDataAdapter();

  if (inherited === undefined) return;

  setCitationDataAdapter({
    ...inherited,
    onOpen: (sources) => {
      inherited.onOpen?.(sources);
      analytics.capture("story_citation_opened", {
        story_id: storyId,
        source_kinds: storyCitationSourceKinds(sources),
      });
    },
  });
};
