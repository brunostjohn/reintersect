import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array } from "effect";
import { speakerCreditIssues, speakerCreditMessage } from "#stories/voice/credits";
import { storyOpSentences } from "#stories/write/ops";
import { opProblem, quoted } from "./problem.ts";

export const speakerProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.flatMap(ops, (at) =>
    Array.flatMap(storyOpSentences(at.op), ({ text, cite }) =>
      Array.map(speakerCreditIssues({ text, cites: cite, evidence: ctx.evidence }), (issue) =>
        opProblem({
          kind: issue.speaker.credit === "unknown" ? "unnamedVoiceCredit" : "probableCredit",
          at,
          message: `${quoted(text)} ${speakerCreditMessage(issue)}`,
        }),
      ),
    ),
  );
