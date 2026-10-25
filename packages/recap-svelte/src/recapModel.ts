import type {
  CallDebriefTarget,
  CallSummary,
  CallSummaryNextStepRef,
  CallSummaryPoint,
  CallSummarySpineSection,
  CallSummarySpineSectionKind,
} from "@reintersect/calls";
import type {
  GuestCallRecap,
  RecapActionItem,
  RecapCall,
  RecapImages,
  RecapPerson,
  RecapStepSide,
  RecapTranscript,
  RecapTranscriptSegment,
  RecapWorkspace,
} from "./types";
import {
  callDebriefRef,
  callSummaryHandleSide,
  callSummaryOwnerName,
  callSummarySpine,
} from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";

const ownTitle = (title: string | null) => title?.trim() || undefined;

interface GuestRecapCallOptions {
  readonly recap: GuestCallRecap;
  readonly images: RecapImages;
}

const guestRecapTitle = ({ title, workspaceName }: GuestCallRecap["call"]) =>
  ownTitle(title) ?? m.calls_recap_guest_call_with({ workspace: workspaceName });

export const guestRecapCall = ({
  recap: { call, participants, summary, viewerParticipantIds, probableRefs = [] },
  images,
}: GuestRecapCallOptions): RecapCall => ({
  title: guestRecapTitle(call),
  subtitle: null,
  startedAt: call.startedAt,
  durationSeconds: call.durationSeconds,
  status: "ready",
  degraded: call.degraded,
  degradedGapMinutes: call.degradedGapMinutes,
  summary,
  people: Array.map(participants, (person) => ({
    id: person.id,
    name: person.name,
    kind: person.kind,
    memberId: null,
    image: images.src(person.image),
    imageSrcset: images.avatarSrcset(person),
    joined: person.joined,
    handle: person.handle,
  })),
  viewerParticipantIds,
  probableRefs,
});

export const guestRecapWorkspace = ({
  recap: { call },
  images,
}: GuestRecapCallOptions): RecapWorkspace => ({
  name: call.workspaceName,
  logo: images.src(call.workspaceLogo),
  logoSrcset: images.avatarSrcset({
    image: call.workspaceLogo,
    imageTransformedAt: call.workspaceLogoTransformedAt,
  }),
});

export const joinedPeople = (people: readonly RecapPerson[]) =>
  Array.filter(people, (person) => person.joined && person.kind !== "agent");

const TERMINAL_PUNCTUATION = /[.!?…]["'”’)]*$/u;

const TRAILING_PAUSE = /[,;:]+$/u;

const asSentence = (text: string, last: boolean) => {
  const trimmed = text.trim();
  const gap = last ? "" : " ";

  return TERMINAL_PUNCTUATION.test(trimmed)
    ? { text: trimmed, tail: gap }
    : { text: trimmed.replace(TRAILING_PAUSE, "").trimEnd(), tail: `.${gap}` };
};

export const recapPointSentences = ({ text, details }: CallSummaryPoint) =>
  details.length === 0
    ? [{ text, tail: "" }]
    : Array.map([text, ...details], (part, index) => asSentence(part, index === details.length));

const NO_TIMES: ReadonlyMap<number, number> = new Map();

export const recapCiteContext = (
  times: ReadonlyMap<number, number>,
  onCite: ((seq: number) => void) | undefined,
) => (onCite === undefined ? { times: NO_TIMES, onCite: () => undefined } : { times, onCite });

export const recapCites = (cites: readonly string[]) =>
  Array.filterMap(cites, (cite) => Option.liftPredicate(Number(cite.slice(1)), Number.isInteger));

export const recapPeopleByHandle = (people: readonly RecapPerson[]) =>
  new Map(
    Array.filterMap(people, (person) =>
      Option.map(Option.fromNullable(person.handle), (handle) => [handle, person] as const),
    ),
  );

interface RecapNextStepOptions {
  readonly call: RecapCall;
  readonly people: ReadonlyMap<string, RecapPerson>;
  readonly ref: CallSummaryNextStepRef;
}

export const recapNextStep = ({
  call,
  people,
  ref: { nextStep, target },
}: RecapNextStepOptions): RecapActionItem => {
  const owner = nextStep.owner === null ? null : (people.get(nextStep.owner) ?? null);
  const ownerName = callSummaryOwnerName({
    owner: nextStep.owner,
    nameOf: (handle) => Option.fromNullable(people.get(handle)?.name),
    reintersect: m.common_labels_reintersect(),
  });
  const key = callDebriefRef(target);

  return {
    key,
    text: nextStep.text,
    cites: recapCites(nextStep.cites),
    owner,
    ownerName: Option.getOrNull(ownerName),
    due: nextStep.due,
    mine: owner !== null && call.viewerParticipantIds.includes(owner.id),
    probable: owner !== null && (call.probableRefs ?? []).includes(key),
    side: callSummaryHandleSide(nextStep.owner),
    target,
  };
};

const STEP_SIDES: readonly RecapStepSide[] = ["them", "us", null];

export const recapStepGroups = (steps: readonly RecapActionItem[]) =>
  Array.filterMap(STEP_SIDES, (side) =>
    pipe(
      Array.filter(steps, (step) => step.side === side),
      Option.liftPredicate(Array.isNonEmptyReadonlyArray),
      Option.map((grouped) => ({ side, steps: grouped })),
    ),
  );

export const recapSpine = (
  summary: CallSummary,
  extraKinds: readonly CallSummarySpineSectionKind[],
) => {
  const spine = callSummarySpine(summary);
  const missing = Array.filter(
    Array.dedupe(extraKinds),
    (kind) => !Array.some(spine, (section) => section.kind === kind),
  );

  return [
    ...spine,
    ...Array.map(missing, (kind): CallSummarySpineSection => ({ kind, entries: [] })),
  ];
};

export const recapNoteTopics = (summary: CallSummary, inSpine: ReadonlySet<string> = new Set()) =>
  Array.filterMap(summary.topics, ({ title, items }, topicIndex) =>
    pipe(
      Array.filterMap(items, (item, itemIndex) => {
        const target = { _tag: "item", topic: topicIndex, item: itemIndex } as const;
        const key = callDebriefRef(target);

        return inSpine.has(key) ? Option.none() : Option.some({ key, item, target });
      }),
      Option.liftPredicate(Array.isNonEmptyReadonlyArray),
      Option.map((notes) => ({ key: `t${topicIndex}`, title, items: notes })),
    ),
  );

export const recapSpineKeys = (spine: readonly CallSummarySpineSection[]) =>
  new Set(
    Array.flatMap(spine, ({ entries }) =>
      Array.map(entries, ({ target }: { readonly target: CallDebriefTarget }) =>
        callDebriefRef(target),
      ),
    ),
  );

export const RECAP_TURN_GAP_MS = 3000;

export const startsRecapTurn = (
  segment: RecapTranscriptSegment,
  previous: RecapTranscriptSegment | null | undefined,
) =>
  previous === undefined ||
  (previous !== null &&
    (previous.participantId !== segment.participantId ||
      segment.startMs - previous.endMs >= RECAP_TURN_GAP_MS));

export const personNames = (people: readonly RecapPerson[]) =>
  new Map(Array.map(people, ({ id, name }) => [id, name] as const));

export const segmentTimes = (transcript: RecapTranscript | undefined) =>
  new Map(Array.map(transcript?.segments ?? [], ({ seq, startMs }) => [seq, startMs] as const));
