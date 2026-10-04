import type { LinearReferenceDetails } from "@reintersect/effect/schema";
import type {
  ProvenanceCallResourceSource,
  ProvenanceExternalResourceSource,
} from "@reintersect/tiptap/isomorphic";
import type { ConnectorRecordFixture } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
import type { ReferenceDataAdapter } from "#svelte/nodes/externalReference/types.ts";
import type { CitationDataAdapter, CitationSourceData } from "./types";
import { getCallRecapPermalink, replyPath } from "@reintersect/effect/schema";
import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
import {
  connectorRecordOf,
  WEB_DETAILS_HERO,
} from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";

const REPLY_ID = "reply-citation-story";

export const RESOURCE_CITATION_ISSUE: LinearReferenceDetails = {
  provider: "linear",
  identifier: "REI-482",
  url: "https://linear.app/acme/issue/REI-482",
  title: "Retry the Granola sync on the second page",
  description: "The sync fails on the second page when the cursor expires.",
  status: "In Progress",
  assignee: "Dana Whitfield",
  priority: "High",
  project: "Connector reliability",
  statusType: "started",
  statusColor: "#f2994a",
  priorityValue: 2,
  teamName: "Reintersect",
  updatedAt: "2026-09-20T17:00:00.000Z",
};

export const RESOURCE_CITATION_SOURCE = {
  kind: "resource",
  provider: "linear",
  ref: "linear:issue:REI-482",
  label: "REI-482 · Retry the Granola sync on the second page",
  url: RESOURCE_CITATION_ISSUE.url,
  part: {
    partId: "comment:c-91",
    kind: "comment",
    url: `${RESOURCE_CITATION_ISSUE.url}#comment-c91`,
    author: "Dana Whitfield",
    bot: false,
  },
  quote: "the cursor expires after ninety seconds, so the second page always 401s",
  via: { kind: "reply", ref: REPLY_ID },
} satisfies ProvenanceExternalResourceSource;

const RESOURCE_CITATION_POST_ID = "post-citation-story";

const RESOURCE_CITATION_VIA: CitationSourceData = {
  href: replyPath({
    parentReplyId: null,
    postId: RESOURCE_CITATION_POST_ID,
    replyId: REPLY_ID,
    teamSlug: "platform",
  }),
  postId: RESOURCE_CITATION_POST_ID,
  teamId: "team-citation-story",
  message: {
    authorId: "actor-morgan",
    author: { id: "actor-morgan", kind: "member", name: "Morgan Lee", imageUrl: undefined },
    content: { type: "doc", content: [] },
    createdAt: Date.parse("2026-09-21T09:30:00.000Z"),
    editedAt: null,
  },
};

export const RESOURCE_CITATION_DATA: CitationDataAdapter = {
  useCitationSource: () => settledQuery(RESOURCE_CITATION_VIA),
};

const CALL_ID = "call-citation-story";
const CALL_PATH = {
  origin: "https://app.reintersect.com",
  callId: CALL_ID,
  postId: RESOURCE_CITATION_POST_ID,
  teamSlug: "platform",
};

export const CALL_CITATION_SOURCE: ProvenanceCallResourceSource = {
  kind: "resource",
  provider: "reintersect",
  ref: `reintersect:call:${CALL_ID}`,
  label: "Decide how to handle expired cursors",
  url: getCallRecapPermalink(CALL_PATH),
  part: {
    partId: "transcript:segment-12:v4",
    kind: "transcript",
    url: getCallRecapPermalink({
      ...CALL_PATH,
      pane: "transcript",
      segment: 12,
      transcriptVersion: 4,
    }),
    author: "Avery Lane",
    bot: false,
    call: {
      callId: CALL_ID,
      transcriptVersion: 4,
      segmentId: "segment-12-v4",
      seq: 12,
      participantId: "member-avery",
      speakerKind: "member",
      startMs: 872_000,
      endMs: 876_500,
    },
  },
  quote: "We can ship the first pass by Tuesday, then verify the fallback with support.",
  via: null,
};

export const CALL_CITATION_UNKNOWN_SPEAKER_SOURCE: ProvenanceCallResourceSource = {
  ...CALL_CITATION_SOURCE,
  part: {
    ...CALL_CITATION_SOURCE.part,
    partId: "transcript:segment-13:v4",
    url: getCallRecapPermalink({
      ...CALL_PATH,
      pane: "transcript",
      segment: 13,
      transcriptVersion: 4,
    }),
    author: null,
    call: {
      ...CALL_CITATION_SOURCE.part.call,
      segmentId: "segment-13-v4",
      seq: 13,
      participantId: "guest-unknown",
      speakerKind: "guest",
      startMs: 877_000,
      endMs: 879_000,
    },
  },
  quote: "Let's confirm the handoff with the support team.",
};

export type ResourceCitationStoryState =
  | "web"
  | "rich-context"
  | "partial-markdown"
  | "edited"
  | "loading"
  | "populated"
  | "bot-comment"
  | "post-linked"
  | "removed"
  | "missing"
  | "error"
  | "call"
  | "call-unknown-speaker";

export const resourceCitationRecord = (state: ResourceCitationStoryState) => {
  if (state === "web") return connectorRecordOf(WEB_DETAILS_HERO);
  if (state === "call" || state === "call-unknown-speaker") return undefined;
  if (state === "edited")
    return {
      ...connectorRecordOf(RESOURCE_CITATION_ISSUE),
      externalUpdatedAt: Date.parse("2026-09-22T09:00:00.000Z"),
    };
  if (state === "loading" || state === "missing" || state === "error") return undefined;

  return connectorRecordOf(RESOURCE_CITATION_ISSUE, {
    goneAt: state === "removed" ? Date.parse("2026-09-22T08:00:00.000Z") : null,
  });
};

export const resourceCitationSource = (state: ResourceCitationStoryState) => {
  if (state === "web") return RESOURCE_CITATION_WEB_SOURCE;
  if (state === "call") return CALL_CITATION_SOURCE;
  if (state === "call-unknown-speaker") return CALL_CITATION_UNKNOWN_SPEAKER_SOURCE;
  if (state === "partial-markdown")
    return {
      ...RESOURCE_CITATION_SOURCE,
      quote: "already covers** sign-in. Keep it",
      excerpt:
        "Earlier checks failed. The `@smoke` project **already covers** sign-in. Keep it under five minutes.",
    };
  if (state === "rich-context")
    return {
      ...RESOURCE_CITATION_SOURCE,
      quote: "The `@smoke` project **already covers** sign-in.",
      excerpt:
        "Earlier checks failed. The `@smoke` project **already covers** sign-in. Keep it under five minutes.",
    };
  if (state === "post-linked") return { ...RESOURCE_CITATION_SOURCE, via: null };
  if (state === "bot-comment") {
    return {
      ...RESOURCE_CITATION_SOURCE,
      part: {
        ...RESOURCE_CITATION_SOURCE.part,
        partId: "comment:c-check",
        author: "github-actions",
        bot: true,
      },
      quote: "Svelte Check Results: no issues found",
    };
  }

  return RESOURCE_CITATION_SOURCE;
};

export interface ResourceCitationDataState {
  readonly row: ConnectorRecordFixture | undefined;
  readonly complete: boolean;
  readonly error: boolean;
}

const RESOURCE_CITATION_ERROR = new Error("Unavailable");

export const resourceCitationReferenceData = (
  read: () => ResourceCitationDataState,
): ReferenceDataAdapter => ({
  scope: "workspace-1",
  useConnectorResource: () => ({
    get current() {
      return read().row;
    },
    get status() {
      const { row, complete, error } = read();
      if (error) return "error";
      if (!complete) return row === undefined ? "loading" : "incomplete";

      return row === undefined ? "notFound" : "complete";
    },
    stale: false,
    get error() {
      return read().error ? RESOURCE_CITATION_ERROR : undefined;
    },
    details: { source: "static" },
  }),
});

export const RESOURCE_CITATION_WEB_SOURCE = {
  ...RESOURCE_CITATION_SOURCE,
  provider: "web",
  ref: `web:${WEB_DETAILS_HERO.url}`,
  label: WEB_DETAILS_HERO.title,
  url: WEB_DETAILS_HERO.url,
  part: { partId: "body", kind: "body", url: null, author: null, bot: false },
  quote: "A pasted link turns into a card with a title and an image.",
  via: null,
} satisfies ProvenanceExternalResourceSource;
