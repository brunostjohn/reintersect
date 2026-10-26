import type { ActivitySummaryEvalFixture } from "./fixture";
import { Array } from "effect";
import { ACTIVITY_SUMMARY_MAX_WORDS } from "#activity/summary/prompt";

const includesText = (haystack: string, needle: string) =>
  haystack.toLowerCase().includes(needle.toLowerCase());

const wordCountOf = (summary: string) => summary.trim().split(/\s+/u).length;

export const scoreActivitySummary = (fixture: ActivitySummaryEvalFixture, summary: string) => ({
  words: wordCountOf(summary),
  withinLength: wordCountOf(summary) <= ACTIVITY_SUMMARY_MAX_WORDS,
  missingMentions: Array.filter(fixture.expected.mentions, (term) => !includesText(summary, term)),
  leakedOmissions: Array.filter(fixture.expected.omits, (term) => includesText(summary, term)),
  hasEmDash: summary.includes("—"),
});
