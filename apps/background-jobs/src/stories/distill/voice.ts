import { Array } from "effect";
import { STORY_PROSE } from "#stories/config";
import { quoted } from "#stories/write/validate/problem";
import { proseFeedback, proseViolations } from "#voice/check";

export const voiceProblems = (text: string) =>
  Array.map(
    Array.filter(proseViolations(text, STORY_PROSE), (violation) => violation !== "dash"),
    (violation) => `${quoted(text)}: ${proseFeedback([violation])}`,
  );
