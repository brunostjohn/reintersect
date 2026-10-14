import type { BriefSentence } from "./labScenarioFixtures";
import { REINTERSECT, THEO } from "./labFixtures";
import { BRIEF } from "./labScenarioFixtures";
import {
  AGENT_CHANGES,
  AGENT_DONE,
  AGENT_FAILED,
  CLAUDE,
  CODEX,
  SOURCE_STACKS,
  withQuestion,
} from "./sourceFixtures";

export const HOME_STACKS = SOURCE_STACKS;

export const withAgentQuestion = withQuestion;

export const AGENT_NOUNS = "agents";

const AGENT_SENTENCES: ReadonlyArray<BriefSentence> = [
  {
    id: "ag1",
    section: "agents",
    text: "Claude Code finished Chunked Slack imports with 6 changed files and opened draft PR #2081 for your review.",
    sure: true,
    circle: null,
    people: [CLAUDE, THEO],
    messages: 3,
    stack: AGENT_CHANGES,
  },
  {
    id: "ag2",
    section: "agents",
    text: "Codex stopped on Fix the flaky calls e2e when its sandbox hit the 60 minute limit. It had reproduced the flake 3 times.",
    sure: true,
    circle: null,
    people: [CODEX],
    messages: 3,
    stack: AGENT_FAILED,
  },
  {
    id: "ag3",
    section: "agents",
    text: "Reintersect drafted the October changelog from 9 merged pull requests.",
    sure: true,
    circle: null,
    people: [REINTERSECT],
    messages: 1,
    stack: AGENT_DONE,
  },
];

export const HOME_BRIEF: ReadonlyArray<BriefSentence> = [
  ...AGENT_SENTENCES,
  ...BRIEF.filter((sentence) => sentence.section !== "needsYou" && sentence.id !== "b5"),
];
