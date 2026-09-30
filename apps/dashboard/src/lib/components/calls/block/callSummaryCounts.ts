import type { CallSummary } from "@reintersect/calls";
import { recapSummaryCounts } from "@reintersect/recap-svelte/sections";
import { Array } from "effect";

const CARD_COUNT_SECTIONS = 3;

export const summaryCountsLabel = (summary: CallSummary) =>
  Array.join(recapSummaryCounts(summary, CARD_COUNT_SECTIONS), " · ");
