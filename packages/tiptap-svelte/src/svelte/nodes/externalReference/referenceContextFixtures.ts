import type {
  ConnectorResourceProviderValue,
  ReferenceContextReason,
  ReferenceContextStatus,
} from "@reintersect/effect/schema";
import type { ReferenceZeroState } from "./connectorRecordFixtures";
import {
  connectorRecordOf,
  referenceZeroContext,
  WEB_DETAILS_HERO,
} from "./connectorRecordFixtures";
import { GRANOLA_STORY_NOTE } from "./referenceStoryFixtures";

export type ReferenceQuoteSource = "page" | "note";

export interface ReferenceContextRowFixture {
  readonly id: string;
  readonly organizationId: string;
  readonly postId: string;
  readonly commentId: string | null;
  readonly hostKey: string;
  readonly provider: ConnectorResourceProviderValue;
  readonly externalRef: string;
  readonly status: ReferenceContextStatus;
  readonly reason: ReferenceContextReason | null;
  readonly line: string | null;
  readonly quote: string | null;
  readonly model: string | null;
  readonly promptVersion: string | null;
  readonly recordRevision: string | null;
  readonly attempts: number;
  readonly generatedAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface ReferenceContextRowOverrides {
  readonly line?: string;
  readonly quote?: string;
  readonly quoteSource?: ReferenceQuoteSource;
}

const CONTEXT_AT = Date.parse("2026-09-24T12:00:00.000Z");

const QUOTE_SOURCE_DETAILS = {
  page: WEB_DETAILS_HERO,
  note: GRANOLA_STORY_NOTE,
} as const;

export const referenceContextRow = (
  status: ReferenceContextStatus,
  { line, quote, quoteSource = "page" }: ReferenceContextRowOverrides = {},
): ReferenceContextRowFixture => {
  const ref = connectorRecordOf(QUOTE_SOURCE_DETAILS[quoteSource]);
  const ready = status === "ready";

  return {
    id: `context-${ref.externalRef}`,
    organizationId: "workspace-1",
    postId: "post_1",
    commentId: null,
    hostKey: "post",
    provider: ref.provider,
    externalRef: ref.externalRef,
    status,
    reason: status === "skipped" ? "nothing_to_add" : null,
    line:
      line ?? (ready ? "The launch checklist here is the one the thread is arguing about." : null),
    quote: quote ?? null,
    model: ready ? "openai/gpt-5.6-luna" : null,
    promptVersion: ready ? "links-context-v1" : null,
    recordRevision: ready ? "revision-1" : null,
    attempts: status === "pending" ? 0 : 1,
    generatedAt: ready ? CONTEXT_AT : null,
    createdAt: CONTEXT_AT,
    updatedAt: CONTEXT_AT,
  };
};

export const referenceContextZero = (
  rows: readonly ReferenceContextRowFixture[],
  read: () => ReferenceZeroState = () => ({ orgId: "workspace-1" }),
) => referenceZeroContext(() => ({ ...read(), contexts: rows }));
