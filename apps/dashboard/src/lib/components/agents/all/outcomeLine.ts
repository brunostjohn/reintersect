import type { AgentOutcome } from "./agentOutcome";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

const PULL_REQUEST_LINES = {
  open: m.agents_all_outcome_pr_open,
  merged: m.agents_all_outcome_pr_merged,
  closed: m.agents_all_outcome_pr_closed,
};

export const outcomeLine = Match.type<AgentOutcome>().pipe(
  Match.discriminatorsExhaustive("kind")({
    waiting: () => m.common_status_waiting_for_approval(),
    running: ({ step }) =>
      step === null ? m.agents_all_status_working() : m.agents_all_status_working_on({ step }),
    failed: ({ detail }) => detail ?? m.agents_status_last_reply_failed(),
    pullRequest: ({ number, repository, state }) =>
      PULL_REQUEST_LINES[state]({ number: String(number), repository }),
    summary: ({ text }) => text,
    steps: ({ done, total }) => m.agents_all_outcome_steps({ done, total }),
    messages: ({ count }) => m.common_counts_messages({ count }),
  }),
);
