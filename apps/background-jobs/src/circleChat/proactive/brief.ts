import type { People } from "@reintersect/chat-structuring/contract";
import type { UnpromptedDetection } from "#circleAgent/unpromptedTypes";
import type {
  BriefLine,
  DetectionAct,
  DetectionSignals,
  PersonLead,
  ReopensAnswer,
  SceneCandidate,
} from "./types.ts";
import { Array, Effect, Option, pipe } from "effect";
import { UNPROMPTED_BRIEF_MAX_CHARS } from "#circleAgent/unpromptedTypes";
import { loadPeople } from "#circleChat/load/people";
import { BRIEF_ELLIPSIS, cited, excerpt, isoDay, sceneLines } from "./briefLines.ts";
import { mentionableMembers } from "./budgets.ts";
import { LeadSource } from "./types.ts";

const leadLine = (name: string) =>
  LeadSource.$match({
    Decision: ({ title, permalink }) =>
      cited(
        `Who might know: ${name}, who took part in the Decision "${excerpt(title)}"`,
        Option.some(permalink),
      ),
    Conversation: ({ title, permalink }) =>
      cited(
        `Who might know: ${name}, who has been talking about "${excerpt(title)}"`,
        Option.some(permalink),
      ),
    Call: ({ title, permalink }) =>
      cited(
        `Who might know: ${name}, who spoke about it on the call "${excerpt(title)}"`,
        Option.some(permalink),
      ),
    Waiting: ({ sinceMs }) => cited(`Waiting on: ${name}, since ${isoDay(sinceMs)}`, Option.none()),
  });

const leadLines = (leads: ReadonlyArray<PersonLead>, people: People) =>
  Array.filterMap(leads, ({ memberId, source }) =>
    Option.map(Option.fromNullable(people[memberId]), (name) => leadLine(name)(source)),
  );

const lineLength = ({ text }: BriefLine) => text.length + 1;

export const fitBrief = (lines: ReadonlyArray<BriefLine>) => {
  const [optional, required] = Array.partition(lines, (line) => line.required);
  const base = Array.reduce(required, 0, (total, line) => total + lineLength(line));
  const totals = Array.drop(
    Array.scan(optional, base, (total, line) => total + lineLength(line)),
    1,
  );
  const fitted = pipe(
    Array.zip(optional, totals),
    Array.takeWhile(([, total]) => total <= UNPROMPTED_BRIEF_MAX_CHARS),
    Array.map(([line]) => line),
  );
  const kept = Array.filter(lines, (line) => line.required || Array.contains(fitted, line));
  const text = Array.join(
    Array.map(kept, (line) => line.text),
    "\n",
  );

  return {
    text:
      text.length > UNPROMPTED_BRIEF_MAX_CHARS
        ? `${text.slice(0, UNPROMPTED_BRIEF_MAX_CHARS - BRIEF_ELLIPSIS.length)}${BRIEF_ELLIPSIS}`
        : text,
    citations: Array.dedupe(Array.getSomes(Array.map(kept, ({ citation }) => citation))),
  };
};

export interface BuildBriefOptions {
  readonly organizationId: string;
  readonly act: DetectionAct;
  readonly signals: DetectionSignals;
  readonly scene: SceneCandidate;
  readonly reopens: Option.Option<ReopensAnswer>;
  readonly evidence: ReadonlyArray<BriefLine>;
  readonly nowMs: number;
}

export const buildBrief = Effect.fn("circleChat.proactive.brief")(function* ({
  organizationId,
  act,
  signals,
  scene,
  reopens,
  evidence,
  nowMs,
}: BuildBriefOptions) {
  const { subject, leads } = signals;
  const { mentionable } = yield* mentionableMembers({
    organizationId,
    postId: Option.some(subject.postId),
    nowMs,
    memberIds: Array.map(leads, ({ memberId }) => memberId),
  });
  const people = yield* loadPeople({ rows: [], ids: mentionable });
  const mentionableLeads = Array.filter(leads, ({ memberId }) =>
    Array.contains(mentionable, memberId),
  );
  const { text, citations } = fitBrief([
    ...sceneLines({ act, subject, scene, reopens, nowMs }),
    ...evidence,
    ...leadLines(mentionableLeads, people),
  ]);

  yield* Effect.annotateCurrentSpan({
    "circle_chat.proactive.brief_chars": text.length,
    "circle_chat.proactive.brief_candidates": mentionable.length,
  });

  return {
    verdict: "scheduled",
    brief: text,
    candidateMemberIds: mentionable,
    citations,
  } satisfies UnpromptedDetection;
});
