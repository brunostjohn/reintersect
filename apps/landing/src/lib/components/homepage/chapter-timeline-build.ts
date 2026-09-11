import type { DemoAgentReveal, DemoView } from "$lib/components/homepage/product/types";
import type { Timeline } from "./chapter-timeline-shared";
import type { ChapterFrame } from "./types";
import { AGENT_OPENING, AGENT_RESPONSE } from "$lib/components/homepage/product/agent-fixtures";
import { messageStreamDuration } from "$lib/components/homepage/product/message-stream";
import { AGENT_REVEALS, conversationPane, createState } from "./chapter-state";
import { BUILD_TIMELINE } from "./chapter-timeline-cues";
import {
  AGENT_MESSAGE_REVEAL_MS,
  AGENT_STATUS_REVEAL_MS,
  buildAgentPhaseAt,
  buildViewAt,
  clamp,
  cubicOut,
  cue,
  cursorFor,
  focusAt,
  PANE_LEAD_MS,
  paneCentred,
  paneTo,
  paneTravelAfterAt,
  paneTravelAt,
  progressAt,
} from "./chapter-timeline-shared";

const AGENT_CUE_REVEALS = AGENT_REVEALS.filter(
  (id) => id !== "openingChain" && id !== "responseChain",
);

const buildAgentRevealsAt = ({
  elapsedMs,
  timeline,
}: {
  elapsedMs: number;
  timeline: Timeline;
}): Record<DemoAgentReveal, number> => {
  const chainAfter = (streamedAt: number) =>
    cubicOut(clamp((elapsedMs - streamedAt) / AGENT_MESSAGE_REVEAL_MS));

  return {
    ...(Object.fromEntries(
      AGENT_CUE_REVEALS.map((id) => [id, cubicOut(progressAt(elapsedMs, cue(timeline, id)))]),
    ) as Record<DemoAgentReveal, number>),
    openingChain: chainAfter(cue(timeline, "assistant").at + messageStreamDuration(AGENT_OPENING)),
    responseChain: chainAfter(cue(timeline, "response").at + messageStreamDuration(AGENT_RESPONSE)),
  };
};

const buildLayersAt = ({
  agentOpen,
  githubOpen,
  returned,
  agentViewProgress,
}: {
  agentOpen: number;
  githubOpen: number;
  returned: number;
  agentViewProgress: number;
}): Record<DemoView, number> => {
  const conversation = returned > 0 ? returned : 1 - Math.min(1, agentOpen + githubOpen);
  const agent = buildAgentLayerAt({ githubOpen, agentViewProgress });

  return {
    compose: 0,
    source: 0,
    conversation,
    agent,
    github: githubOpen * (1 - returned),
  };
};

const buildAgentLayerAt = ({
  githubOpen,
  agentViewProgress,
}: {
  githubOpen: number;
  agentViewProgress: number;
}) => (githubOpen > 0 ? 1 - githubOpen : agentViewProgress);

const buildStatusProgressAt = ({
  elapsedMs,
  timeline,
}: {
  elapsedMs: number;
  timeline: Timeline;
}) => {
  const phaseProgress = (at: number) =>
    Math.max(0, Math.min(1, (elapsedMs - at) / AGENT_STATUS_REVEAL_MS));

  if (elapsedMs < cue(timeline, "agentReading").at) {
    return cubicOut(progressAt(elapsedMs, cue(timeline, "execute")));
  }
  if (elapsedMs < cue(timeline, "agentOpen").at) {
    return cubicOut(phaseProgress(cue(timeline, "agentReading").at));
  }

  return 1;
};

const buildPhaseAt = ({
  elapsedMs,
  timeline,
  agentOpen,
  agentReveals,
}: {
  elapsedMs: number;
  timeline: Timeline;
  agentOpen: number;
  agentReveals: Record<DemoAgentReveal, number>;
}) => {
  if (elapsedMs < cue(timeline, "agentReading").at) return "starting" as const;
  if (elapsedMs < cue(timeline, "agentOpen").at) return "reading" as const;

  return buildAgentPhaseAt(agentOpen, agentReveals);
};

const buildPaneFor = ({ elapsedMs, timeline }: { elapsedMs: number; timeline: Timeline }) => {
  const githubCreditAt = cue(timeline, "githubCredit").at;
  const pullRequestAt = cue(timeline, "pullRequest").at;
  const downloadAt = cue(timeline, "download").at;
  const resultAt = cue(timeline, "result").at;
  const terminalAt = cue(timeline, "terminal").at;
  const responseAt = cue(timeline, "response").at;
  const editAt = cue(timeline, "edit").at;
  const testFileAt = cue(timeline, "testFile").at;
  const commandAt = cue(timeline, "command").at;
  const samAt = cue(timeline, "sam").at;
  const leoAt = cue(timeline, "leo").at;
  if (elapsedMs < cue(timeline, "execute").at - PANE_LEAD_MS) return conversationPane();
  if (elapsedMs >= cue(timeline, "return").at) return conversationPane("agent-card", 20, 1);
  if (elapsedMs >= githubCreditAt) {
    return paneCentred("github", "github-credit", paneTravelAfterAt(elapsedMs, githubCreditAt));
  }
  if (elapsedMs >= pullRequestAt) {
    return paneTo("agent-download", "pull-request", paneTravelAfterAt(elapsedMs, pullRequestAt));
  }
  if (elapsedMs >= downloadAt) {
    return paneTo("agent-result", "agent-download", paneTravelAfterAt(elapsedMs, downloadAt));
  }
  if (elapsedMs >= resultAt) {
    return paneTo("agent-terminal", "agent-result", paneTravelAfterAt(elapsedMs, resultAt));
  }
  if (elapsedMs >= terminalAt) {
    return paneTo("agent-command", "agent-terminal", paneTravelAfterAt(elapsedMs, terminalAt));
  }
  if (elapsedMs >= commandAt) {
    return paneTo("agent-test", "agent-command", paneTravelAfterAt(elapsedMs, commandAt));
  }
  if (elapsedMs >= testFileAt) {
    return paneTo("agent-edit", "agent-test", paneTravelAfterAt(elapsedMs, testFileAt));
  }
  if (elapsedMs >= editAt) {
    return paneTo("agent-response", "agent-edit", paneTravelAfterAt(elapsedMs, editAt));
  }
  if (elapsedMs >= responseAt) {
    return paneTo("agent-sam", "agent-response", paneTravelAfterAt(elapsedMs, responseAt));
  }
  if (elapsedMs >= samAt) {
    return paneTo("agent-leo", "agent-sam", paneTravelAfterAt(elapsedMs, samAt));
  }
  if (elapsedMs >= leoAt) {
    return paneTo("agent-work", "agent-leo", paneTravelAfterAt(elapsedMs, leoAt));
  }
  if (elapsedMs >= cue(timeline, "agentOpen").at) {
    return paneTo(
      "agent-card",
      "agent-work",
      paneTravelAfterAt(elapsedMs, cue(timeline, "agentOpen").at),
    );
  }

  if (elapsedMs >= cue(timeline, "execute").at) {
    return paneTo(
      "execute",
      "agent-card",
      paneTravelAfterAt(elapsedMs, cue(timeline, "execute").at),
    );
  }

  return conversationPane("execute", 20, paneTravelAt(elapsedMs, cue(timeline, "execute").at));
};

export const buildFrame = (elapsedMs: number): ChapterFrame => {
  const timeline = BUILD_TIMELINE;
  const agentOpen = cubicOut(progressAt(elapsedMs, cue(timeline, "agentOpen")));
  const githubOpen = cubicOut(progressAt(elapsedMs, cue(timeline, "githubCredit")));
  const returned = cubicOut(progressAt(elapsedMs, cue(timeline, "return")));
  const agentReveals = buildAgentRevealsAt({ elapsedMs, timeline });

  const statusProgress = buildStatusProgressAt({ elapsedMs, timeline });
  const agentElapsedMs = Math.max(0, elapsedMs - cue(timeline, "execute").at);
  const agentTokenElapsed = {
    opening: Math.max(0, elapsedMs - cue(timeline, "assistant").at),
    response: Math.max(0, elapsedMs - cue(timeline, "response").at),
    result: Math.max(0, elapsedMs - cue(timeline, "result").at),
  };
  const agentViewProgress = agentOpen * (1 - githubOpen) * (1 - returned);
  const view = buildViewAt(agentOpen, githubOpen, returned);
  const phase = buildPhaseAt({ elapsedMs, timeline, agentOpen, agentReveals });
  const layers = buildLayersAt({
    agentOpen,
    githubOpen,
    returned,
    agentViewProgress,
  });
  const pane = buildPaneFor({
    elapsedMs,
    timeline,
  });
  const state = createState(elapsedMs, {
    view,
    replyCount: 4,
    replyReveals: [1, 1, 1, 1],
    subreplyProgress: 1,
    decision: true,
    decisionInsertionProgress: 1,
    decisionProgress: 1,
    decisionPhase: "published",
    agentPhase: phase,
    agentCardProgress: cubicOut(progressAt(elapsedMs, cue(timeline, "execute"))),
    agentElapsedMs,
    agentTokenElapsed,
    agentReveals,
    agentScroll: 0,
    statusProgress,
    focus: focusAt(elapsedMs, timeline),
    pane,
    layers,
  });
  const cursor = cursorFor(
    elapsedMs,
    [
      { at: cue(timeline, "execute").at, target: "execute", fadeAt: cue(timeline, "execute").at },
      {
        at: cue(timeline, "agentOpen").at,
        target: "agent-card",
        fadeAt: cue(timeline, "agentOpen").at,
      },
      {
        at: cue(timeline, "githubCredit").at,
        target: "pull-request",
        fadeAt: cue(timeline, "githubCredit").at,
      },
      { at: cue(timeline, "return").at, target: "github-back", fadeAt: cue(timeline, "return").at },
    ],
    "decision",
  );

  return {
    state,
    cursor,
  };
};
