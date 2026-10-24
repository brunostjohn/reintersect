import type { JSONContent } from "@tiptap/core";
import type { AgentRenderOptions } from "./types.ts";
import { String } from "effect";
import { renderBlocks } from "./blocks.ts";
import { renderBoundedBlocks } from "./truncate.ts";

export type {
  AgentAssetRef,
  AgentBlockRef,
  AgentBlockView,
  AgentReferenceRef,
  AgentReferenceView,
  AgentRenderLookups,
  AgentRenderOptions,
  AssetView,
  IntegrationBlockView,
  PollOptionView,
  PollView,
  QuoteSourceRef,
  QuoteSourceView,
} from "./types.ts";

export const renderAgentDocument = (
  doc: JSONContent,
  { lookups = {}, maxChars }: AgentRenderOptions = {},
) => {
  const ctx = { lookups, inQuote: false };
  const blocks = doc.content ?? [];
  const full = String.trim(renderBlocks(blocks, ctx));

  if (maxChars === undefined || full.length <= maxChars) return full;

  return String.trim(renderBoundedBlocks({ blocks, maxChars, ctx }));
};
