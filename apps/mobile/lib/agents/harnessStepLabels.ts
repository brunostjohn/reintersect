import type {
  HarnessBackgroundCommandStep,
  HarnessStepPart,
  HarnessSubagentStep,
  HarnessToolStep,
  HarnessWebSearchStep,
  StepActivity,
  StepPhase,
} from "./types";
import { m } from "@reintersect/copy/messages";
import {
  activityOf,
  DECLINED,
  ELLIPSIS,
  ongoingLabel,
  phaseOf,
  phraseSegment,
  plainActivity,
  sentenceCase,
  subjected,
  subjectSegment,
  textSegment,
} from "./activityLabels";
import { agentCallActivity } from "./agentCallLabels";
import { detailStepActivity } from "./harnessDetailLabels";

const toolActivity = (phase: StepPhase, { name, server }: HarnessToolStep) => {
  const origin =
    server === undefined ? [] : [textSegment(m.agents_activity_tool_call_from({ server }))];
  const sentence = (lead: string, tail: string) => [
    textSegment(lead),
    subjectSegment(name),
    ...origin,
    textSegment(tail),
  ];

  if (phase === "declined") return DECLINED;
  if (phase === "running")
    return activityOf("tools", sentence(m.agents_activity_tool_call_using_lead(), ELLIPSIS));
  if (phase === "settled")
    return activityOf("tools", sentence(m.agents_activity_tool_call_used_lead(), "."));
  if (phase === "failed")
    return activityOf("alert", sentence(m.agents_activity_tool_call_failed_lead(), "."));

  return activityOf("ban", sentence(m.agents_activity_tool_call_stopped_lead(), "."));
};

const unqueriedWebSearch = (phase: StepPhase) => {
  if (phase === "running")
    return plainActivity("search", ongoingLabel(m.agents_activity_web_searching()));
  if (phase === "settled") return plainActivity("search", m.agents_activity_web_searched_once());
  if (phase === "failed") return plainActivity("search", m.agents_activity_web_search_failed());
  if (phase === "stopped") return plainActivity("ban", m.agents_activity_web_search_stopped());

  return plainActivity("search", m.agents_activity_web_search_declined());
};

const webSearchActivity = (part: HarnessStepPart, { query }: HarnessWebSearchStep) => {
  const phase = phaseOf(part);

  if (query === undefined || query.trim() === "" || phase === "stopped" || phase === "declined")
    return unqueriedWebSearch(phase);
  if (phase === "failed") return plainActivity("search", m.agents_activity_web_search_failed());

  const settled = phase === "settled";

  return activityOf("search", [
    textSegment(
      settled
        ? m.agents_activity_web_searched_for_lead()
        : m.agents_activity_web_searching_for_lead(),
    ),
    phraseSegment(query),
    textSegment(settled ? "." : ELLIPSIS),
  ]);
};

const subagentSettled = (step: HarnessSubagentStep) => step.background && step.result === undefined;

const describedSubagent = (phase: StepPhase, step: HarnessSubagentStep, description: string) =>
  subjected({
    phase,
    icon: "bot",
    leads: {
      running: m.agents_activity_subagent_running_lead(),
      settled: subagentSettled(step)
        ? m.agents_activity_subagent_started_lead()
        : m.agents_activity_subagent_ran_lead(),
      failed: m.agents_activity_subagent_failed_lead(),
      stopped: m.agents_activity_subagent_stopped_lead(),
    },
    subject: phraseSegment(sentenceCase(description)),
  });

const undescribedSubagent = (phase: StepPhase, step: HarnessSubagentStep): StepActivity => {
  if (phase === "declined") return DECLINED;
  if (phase === "running")
    return plainActivity("bot", ongoingLabel(m.agents_activity_subagent_running()));
  if (phase === "settled")
    return plainActivity(
      "bot",
      subagentSettled(step)
        ? m.agents_activity_subagent_started()
        : m.agents_activity_subagent_ran(),
    );
  if (phase === "failed") return plainActivity("alert", m.agents_activity_subagent_failed());

  return plainActivity("ban", m.agents_activity_subagent_stopped());
};

export const subagentActivity = (phase: StepPhase, step: HarnessSubagentStep) => {
  const description = step.description?.trim() ?? "";

  return description === ""
    ? undescribedSubagent(phase, step)
    : describedSubagent(phase, step, description);
};

const backgroundCommandActivity = (phase: StepPhase, { command }: HarnessBackgroundCommandStep) => {
  if (phase === "stopped")
    return activityOf("ban", [
      textSegment(m.agents_activity_command_stopped_lead()),
      subjectSegment(command),
      textSegment("."),
    ]);

  return subjected({
    phase,
    icon: "terminal",
    leads: {
      running: m.agents_activity_background_command_starting_lead(),
      settled: m.agents_activity_background_command_started_lead(),
      failed: m.agents_activity_background_command_failed_lead(),
      stopped: m.agents_activity_command_stopped_lead(),
    },
    subject: subjectSegment(command),
    tail: m.agents_activity_background_command_tail(),
  });
};

export const harnessStepActivity = (part: HarnessStepPart) => {
  const { step } = part;
  const phase = phaseOf(part);

  switch (step.kind) {
    case "webSearch":
      return webSearchActivity(part, step);
    case "subagent":
      return subagentActivity(phase, step);
    case "backgroundCommand":
      return backgroundCommandActivity(phase, step);
    case "tool":
      return toolActivity(phase, step);
    case "agentCall":
      return agentCallActivity(part, step);
    default:
      return detailStepActivity(phase, step);
  }
};

export const stepErrorText = (part: HarnessStepPart) =>
  part.state === "output-error" && part.stopped !== true ? (part.errorText?.trim() ?? "") : "";
