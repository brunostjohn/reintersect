import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import { Array, Match, Option } from "effect";
import { MAX_CONNECTION_WRITES } from "./ledgerLimits";

export type CircleAgentOutcomeName =
  | "Reply"
  | "React"
  | "StartChat"
  | "StartRun"
  | "StartDecision"
  | "ScheduleCall"
  | "OpenSharedConversation"
  | "StayQuiet";

export type CircleAgentWriteKind =
  | "memory"
  | "bookmark"
  | "checkBack"
  | "note"
  | "routine"
  | "watch"
  | "steer"
  | "status";

export type CircleAgentRequesterKind = "member" | "none";

export type CircleAgentSourceKind = "message" | "checkBackPromise" | "run" | "origin";

export interface CircleAgentModeTraits {
  readonly requester: CircleAgentRequesterKind;
  readonly source: CircleAgentSourceKind;
  readonly outcomes: ReadonlyArray<CircleAgentOutcomeName>;
  readonly mentionCap: Option.Option<number>;
  readonly connectionTools: boolean;
  readonly connectionWriteLimit: number;
  readonly integrationTools: boolean;
  readonly writes: ReadonlyArray<CircleAgentWriteKind>;
  readonly dmReach: boolean;
  readonly typing: boolean;
  readonly citationRequired: boolean;
}

export const UNPROMPTED_MENTION_CAP = 2;

export const OVERLAP_MENTION_CAP = 3;

export const RUN_REPORT_MENTION_CAP = 1;

const PERSON_WRITES: ReadonlyArray<CircleAgentWriteKind> = [
  "memory",
  "bookmark",
  "checkBack",
  "note",
  "routine",
  "watch",
  "steer",
  "status",
];

const PERSON_OUTCOMES: ReadonlyArray<CircleAgentOutcomeName> = [
  "Reply",
  "React",
  "StartChat",
  "StartRun",
  "StartDecision",
  "ScheduleCall",
];

const asked: CircleAgentModeTraits = {
  requester: "member",
  source: "message",
  outcomes: PERSON_OUTCOMES,
  mentionCap: Option.none(),
  connectionTools: true,
  connectionWriteLimit: MAX_CONNECTION_WRITES,
  integrationTools: true,
  writes: PERSON_WRITES,
  dmReach: true,
  typing: true,
  citationRequired: false,
};

interface UnpromptedTraitsOptions {
  readonly outcomes: ReadonlyArray<CircleAgentOutcomeName>;
  readonly mentionCap: number;
  readonly citationRequired: boolean;
}

const unprompted = ({
  outcomes,
  mentionCap,
  citationRequired,
}: UnpromptedTraitsOptions): CircleAgentModeTraits => ({
  requester: "none",
  source: "origin",
  outcomes,
  mentionCap: Option.some(mentionCap),
  connectionTools: true,
  connectionWriteLimit: 0,
  integrationTools: false,
  writes: ["note"],
  dmReach: false,
  typing: false,
  citationRequired,
});

export const circleAgentModeTraits = (trigger: CircleAgentTrigger) =>
  Match.value(trigger).pipe(
    Match.when("explicit", () => asked),
    Match.when(
      "implicit",
      (): CircleAgentModeTraits => ({
        ...asked,
        outcomes: [...PERSON_OUTCOMES, "StayQuiet"],
        dmReach: false,
      }),
    ),
    Match.when(
      "checkBack",
      (): CircleAgentModeTraits => ({
        ...asked,
        source: "checkBackPromise",
        outcomes: ["Reply", "StayQuiet"],
        connectionTools: false,
        connectionWriteLimit: 0,
        integrationTools: false,
        writes: ["note"],
        dmReach: false,
      }),
    ),
    Match.when(
      "runReport",
      (): CircleAgentModeTraits => ({
        ...asked,
        source: "run",
        outcomes: ["Reply"],
        mentionCap: Option.some(RUN_REPORT_MENTION_CAP),
        connectionWriteLimit: 0,
        integrationTools: false,
        writes: ["note"],
        dmReach: false,
      }),
    ),
    Match.when("proactive", () =>
      unprompted({
        outcomes: ["Reply", "StayQuiet"],
        mentionCap: UNPROMPTED_MENTION_CAP,
        citationRequired: false,
      }),
    ),
    Match.when("overlap", () =>
      unprompted({
        outcomes: ["OpenSharedConversation", "StayQuiet"],
        mentionCap: OVERLAP_MENTION_CAP,
        citationRequired: true,
      }),
    ),
    Match.when("routine", () =>
      unprompted({
        outcomes: ["Reply", "StayQuiet"],
        mentionCap: UNPROMPTED_MENTION_CAP,
        citationRequired: false,
      }),
    ),
    Match.when("watch", () =>
      unprompted({
        outcomes: ["Reply", "StayQuiet"],
        mentionCap: UNPROMPTED_MENTION_CAP,
        citationRequired: true,
      }),
    ),
    Match.exhaustive,
  );

export const offersOutcome = (traits: CircleAgentModeTraits, outcome: CircleAgentOutcomeName) =>
  Array.contains(traits.outcomes, outcome);

export const allowsWrite = (traits: CircleAgentModeTraits, kind: CircleAgentWriteKind) =>
  Array.contains(traits.writes, kind);
