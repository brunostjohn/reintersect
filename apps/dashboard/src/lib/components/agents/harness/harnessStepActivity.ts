import type { PartActivity } from "$lib/components/agents/parts/activity";
import type { StepPhase } from "./harnessStepPhase";
import type {
  HarnessBackgroundCommandStep,
  HarnessStepPart,
  HarnessSubagentStep,
  HarnessToolStep,
  HarnessWebSearchStep,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Match, Option, Predicate, Record } from "effect";
import { ALERT_ICON, BAN_ICON, getWebSearchActivity } from "$lib/components/agents/parts/activity";
import {
  phraseSegment,
  subjectSegment,
  textSegment,
} from "$lib/components/agents/parts/codingLabels";
import { ELLIPSIS, lowerFirst, ongoingLabel } from "$lib/components/agents/parts/sentence";
import { agentCallPhase, getAgentCallActivity } from "./agentCallActivity";
import { getDetailStepActivity } from "./harnessDetailActivity";
import {
  activityOf,
  DECLINED,
  phaseOf,
  SEARCH_ICON,
  SUBAGENT_ICON,
  TERMINAL_ICON,
  TOOL_ICON,
} from "./harnessStepPhase";

export interface StepCodeBlock {
  readonly language: string;
  readonly content: string;
}

const SENTENCE_START = /^\p{Lu}\p{Ll}/u;

const toolActivity = (phase: StepPhase, { name, server }: HarnessToolStep) => {
  const origin =
    server === undefined ? [] : [textSegment(m.agents_activity_tool_call_from({ server }))];
  const sentence = (lead: string, tail: string) => [
    textSegment(lead),
    subjectSegment(name),
    ...origin,
    textSegment(tail),
  ];

  return Match.value(phase).pipe(
    Match.when("running", () =>
      activityOf(TOOL_ICON, sentence(m.agents_activity_tool_call_using_lead(), ELLIPSIS)),
    ),
    Match.when("settled", () =>
      activityOf(TOOL_ICON, sentence(m.agents_activity_tool_call_used_lead(), ".")),
    ),
    Match.when("failed", () =>
      activityOf(ALERT_ICON, sentence(m.agents_activity_tool_call_failed_lead(), ".")),
    ),
    Match.when("stopped", () =>
      activityOf(BAN_ICON, sentence(m.agents_activity_tool_call_stopped_lead(), ".")),
    ),
    Match.when("declined", () => DECLINED),
    Match.exhaustive,
  );
};

const unqueriedWebSearch = (phase: StepPhase): PartActivity =>
  Match.value(phase).pipe(
    Match.when("running", () => ({
      icon: SEARCH_ICON,
      label: ongoingLabel(m.agents_activity_web_searching()),
    })),
    Match.when("settled", () => ({
      icon: SEARCH_ICON,
      label: m.agents_activity_web_searched_once(),
    })),
    Match.when("failed", () => ({
      icon: SEARCH_ICON,
      label: m.agents_activity_web_search_failed(),
    })),
    Match.when("stopped", () => ({
      icon: BAN_ICON,
      label: m.agents_activity_web_search_stopped(),
    })),
    Match.when("declined", () => ({
      icon: SEARCH_ICON,
      label: m.agents_activity_web_search_declined(),
    })),
    Match.exhaustive,
  );

const webSearchActivity = (part: HarnessStepPart, { query, sources }: HarnessWebSearchStep) =>
  query === undefined || query.trim() === "" || part.stopped === true
    ? unqueriedWebSearch(phaseOf(part))
    : getWebSearchActivity({
        state: part.state,
        call: { index: 0, toolSlug: part.toolName, query, sources },
      });

export const sentenceCase = (text: string) => (SENTENCE_START.test(text) ? lowerFirst(text) : text);

const describedSubagent = (phase: StepPhase, step: HarnessSubagentStep, description: string) => {
  const sentence = (lead: string, tail: string) => [
    textSegment(lead),
    phraseSegment(sentenceCase(description)),
    textSegment(tail),
  ];

  return Match.value(phase).pipe(
    Match.when("running", () =>
      activityOf(SUBAGENT_ICON, sentence(m.agents_activity_subagent_running_lead(), ELLIPSIS)),
    ),
    Match.when("settled", () =>
      activityOf(
        SUBAGENT_ICON,
        sentence(
          step.background && step.result === undefined
            ? m.agents_activity_subagent_started_lead()
            : m.agents_activity_subagent_ran_lead(),
          ".",
        ),
      ),
    ),
    Match.when("failed", () =>
      activityOf(ALERT_ICON, sentence(m.agents_activity_subagent_failed_lead(), ".")),
    ),
    Match.when("stopped", () =>
      activityOf(BAN_ICON, sentence(m.agents_activity_subagent_stopped_lead(), ".")),
    ),
    Match.when("declined", () => DECLINED),
    Match.exhaustive,
  );
};

const undescribedSubagent = (phase: StepPhase, step: HarnessSubagentStep): PartActivity =>
  Match.value(phase).pipe(
    Match.when("running", () => ({
      icon: SUBAGENT_ICON,
      label: ongoingLabel(m.agents_activity_subagent_running()),
    })),
    Match.when("settled", () => ({
      icon: SUBAGENT_ICON,
      label:
        step.background && step.result === undefined
          ? m.agents_activity_subagent_started()
          : m.agents_activity_subagent_ran(),
    })),
    Match.when("failed", () => ({ icon: ALERT_ICON, label: m.agents_activity_subagent_failed() })),
    Match.when("stopped", () => ({ icon: BAN_ICON, label: m.agents_activity_subagent_stopped() })),
    Match.when("declined", () => DECLINED),
    Match.exhaustive,
  );

const subagentActivity = (phase: StepPhase, step: HarnessSubagentStep) => {
  const description = step.description?.trim() ?? "";

  return description === ""
    ? undescribedSubagent(phase, step)
    : describedSubagent(phase, step, description);
};

const backgroundCommandActivity = (phase: StepPhase, { command }: HarnessBackgroundCommandStep) => {
  const sentence = (lead: string, tail: string) => [
    textSegment(lead),
    subjectSegment(command),
    textSegment(`${m.agents_activity_background_command_tail()}${tail}`),
  ];

  return Match.value(phase).pipe(
    Match.when("running", () =>
      activityOf(
        TERMINAL_ICON,
        sentence(m.agents_activity_background_command_starting_lead(), ELLIPSIS),
      ),
    ),
    Match.when("settled", () =>
      activityOf(TERMINAL_ICON, sentence(m.agents_activity_background_command_started_lead(), ".")),
    ),
    Match.when("failed", () =>
      activityOf(ALERT_ICON, sentence(m.agents_activity_background_command_failed_lead(), ".")),
    ),
    Match.when("stopped", () =>
      activityOf(BAN_ICON, [
        textSegment(m.agents_activity_command_stopped_lead()),
        subjectSegment(command),
        textSegment("."),
      ]),
    ),
    Match.when("declined", () => DECLINED),
    Match.exhaustive,
  );
};

export const getHarnessStepActivity = (part: HarnessStepPart) =>
  Match.value(part.step).pipe(
    Match.discriminatorsExhaustive("kind")({
      webSearch: (step) => webSearchActivity(part, step),
      subagent: (step) => subagentActivity(phaseOf(part), step),
      backgroundCommand: (step) => backgroundCommandActivity(phaseOf(part), step),
      tool: (step) => toolActivity(phaseOf(part), step),
      webPage: (step) => getDetailStepActivity(phaseOf(part), step),
      plan: (step) => getDetailStepActivity(phaseOf(part), step),
      skill: (step) => getDetailStepActivity(phaseOf(part), step),
      monitor: (step) => getDetailStepActivity(phaseOf(part), step),
      agentCall: (step) =>
        getAgentCallActivity({ step, phase: agentCallPhase(part, step), name: Option.none() }),
    }),
  );

export const getStepErrorText = (part: HarnessStepPart) =>
  part.state === "output-error" && part.stopped !== true ? (part.errorText?.trim() ?? "") : "";

export const stepCodeBlock = (value: unknown) =>
  Match.value(value).pipe(
    Match.when(Predicate.isNullable, () => Option.none<StepCodeBlock>()),
    Match.when(Predicate.isString, (text) =>
      Option.liftPredicate(
        { language: "plaintext", content: text },
        ({ content }) => content.trim() !== "",
      ),
    ),
    Match.when(
      (candidate: unknown) => Predicate.isRecord(candidate) && Record.isEmptyRecord(candidate),
      () => Option.none<StepCodeBlock>(),
    ),
    Match.orElse((json) =>
      Option.some<StepCodeBlock>({ language: "json", content: JSON.stringify(json, null, 2) }),
    ),
  );
