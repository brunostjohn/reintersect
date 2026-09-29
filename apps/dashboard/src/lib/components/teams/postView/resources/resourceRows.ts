import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import type { ResourceChipState } from "./resourceChip";
import type { LinkedResource, PostResourceGroup, ResourceRow } from "./types";
import {
  ConnectorResourceLinearDetailsSchema,
  connectorResourceLabel,
  connectorResourceStateOf,
  referenceDetailsOfRecord,
} from "@reintersect/effect/schema";
import { connectorRecordOfRow } from "@reintersect/tiptap-svelte";
import { Option, Schema } from "effect";

interface ConnectorResourceRowOptions {
  readonly provider: ConnectorResourceProviderValue;
  readonly externalRef: string;
  readonly resource: LinkedResource["resource"];
  readonly group: PostResourceGroup;
  readonly chip: ResourceChipState;
  readonly savedTitle?: string | null;
  readonly reason?: string | null;
}

const linearWorkflowState = (details: unknown) =>
  Option.match(Schema.decodeUnknownOption(ConnectorResourceLinearDetailsSchema)(details), {
    onNone: () => ({ stateType: null, stateColor: null }),
    onSome: (linear) =>
      linear.kind === "issue"
        ? { stateType: linear.stateType ?? null, stateColor: linear.stateColor ?? null }
        : { stateType: null, stateColor: null },
  });

export const connectorResourceRow = ({
  provider,
  externalRef,
  resource,
  group,
  chip,
  savedTitle = null,
  reason = null,
}: ConnectorResourceRowOptions): ResourceRow => {
  const record = resource ? connectorRecordOfRow(resource) : undefined;

  return {
    provider,
    externalRef,
    url: resource?.url ?? null,
    title: resource?.title ?? connectorResourceLabel(externalRef),
    savedTitle,
    state:
      record && record.syncedAt !== null && record.state !== null
        ? connectorResourceStateOf(record).label
        : null,
    ...linearWorkflowState(resource?.details),
    synced: record !== undefined && record.syncedAt !== null,
    details: record ? Option.getOrUndefined(referenceDetailsOfRecord(record)) : undefined,
    group,
    chip,
    reason,
  };
};
