import { Predicate, pipe, Record } from "effect";
import { redactBearerValues } from "$lib/analytics/bearerUrls";

interface HexclaveEvent {
  readonly event_type: "$page-view" | "$click";
  readonly event_at_ms: number;
  readonly data: Record<string, unknown>;
}

const CHAIN_CONTENT = /:(?:text|attr__title)="(?:[^"\\]|\\.)*"/g;

const stripChainContent = (chain: unknown) =>
  Predicate.isString(chain) ? chain.replace(CHAIN_CONTENT, "") : chain;

export const scrubHexclaveEvent = (event: HexclaveEvent) => ({
  ...event,
  data: pipe(
    redactBearerValues(event.data),
    Record.remove("text"),
    Record.modify("elements_chain", stripChainContent),
  ),
});
