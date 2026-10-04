import type { MemoryWrite } from "@reintersect/agent-memory";
import type { CallSummary, CallSummaryAgreement, CallSummaryItem } from "@reintersect/calls";
import type { CallCounterparts } from "#calls/counterparts/types";
import type { MirrorCall, MirrorParticipant, MirrorSegment } from "#memory/callSelect";
import type { MirrorContext, MirrorOwner } from "#memory/types";
import { summaryHandlesByParticipant } from "@reintersect/effect/calls";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, HashMap, Option, pipe, String } from "effect";
import { counterpartWrites, isTheirs } from "#memory/callMirrorCounterpart";
import {
  callProvenance,
  citedSegment,
  dueAtOf,
  figureKeyOf,
  mirrorWrite,
} from "#memory/callMirrorProvenance";
import { properNounTokens } from "#memory/callMirrorText";
import { timelineOrigin } from "#memory/callTurns";

const UNNAMED_GUEST = "Guest";

const activeMember = ({ member }: MirrorParticipant) =>
  Option.filter(Option.fromNullable(member), ({ deactivated }) => !deactivated);

const guestName = ({ guestName: name }: MirrorParticipant) =>
  pipe(
    Option.fromNullable(name),
    Option.map(String.trim),
    Option.filter((trimmed) => String.isNonEmpty(trimmed) && trimmed !== UNNAMED_GUEST),
    Option.getOrNull,
  );

const summaryOwners = (call: MirrorCall, segments: ReadonlyArray<MirrorSegment>) => {
  const handles = summaryHandlesByParticipant({
    participants: call.participants,
    speakerIds: new Set(segments.map(({ participantId }) => participantId)),
  });

  return pipe(
    call.participants,
    Array.filterMap((participant) =>
      pipe(
        Option.fromNullable(handles.get(participant.id)),
        Option.flatMap((handle) =>
          Option.map(
            participant.kind === "guest" || participant.kind === "external"
              ? Option.some<MirrorOwner>({
                  memberId: null,
                  name: guestName(participant),
                  participantId: participant.id,
                })
              : Option.map(
                  activeMember(participant),
                  (member): MirrorOwner => ({
                    memberId: member.id,
                    name: userDisplayName(member.user),
                    participantId: participant.id,
                  }),
                ),
            (owner) => [handle, owner] as const,
          ),
        ),
      ),
    ),
    HashMap.fromIterable,
  );
};

const isAgreement = (item: CallSummaryItem): item is CallSummaryAgreement =>
  item._tag === "agreement";

const agreementWrites = (summary: CallSummary, context: MirrorContext) =>
  pipe(
    summary.topics,
    Array.flatMap(({ items }) => Array.filter(items, isAgreement)),
    Array.map((item) => {
      const segment = citedSegment(item.cites, context);

      return mirrorWrite({
        aboutMemberId: null,
        context,
        dueAt: null,
        entities: [],
        kind: "decision",
        provenance: callProvenance({
          authorMemberId: Option.getOrNull(
            Option.flatMap(segment, ({ participantId }) =>
              HashMap.get(context.speakerMembers, participantId),
            ),
          ),
          context,
          segment,
        }),
        relations: [],
        salience: "core",
        tag: null,
        text: item.text,
      });
    }),
  );

const ourStepWrites = (summary: CallSummary, context: MirrorContext) =>
  pipe(
    summary.nextSteps,
    Array.filter(({ owner }) => !isTheirs(owner, context)),
    Array.map((step) => {
      const owner = pipe(
        Option.fromNullable(step.owner),
        Option.flatMap((handle) => HashMap.get(context.owners, handle)),
      );
      const ownerMemberId = Option.getOrNull(
        Option.flatMap(owner, ({ memberId }) => Option.fromNullable(memberId)),
      );

      return mirrorWrite({
        aboutMemberId: ownerMemberId,
        context,
        dueAt: dueAtOf(step.due),
        entities: [],
        kind: "commitment",
        provenance: callProvenance({
          authorMemberId: ownerMemberId,
          context,
          segment: citedSegment(step.cites, context),
        }),
        relations: [],
        salience: "useful",
        tag: null,
        text: pipe(
          Option.flatMap(owner, ({ name }) => Option.fromNullable(name)),
          Option.match({
            onNone: () => step.text,
            onSome: (name) => `${name}: ${step.text}`,
          }),
        ),
      });
    }),
  );

const sameFigure = (left: MemoryWrite, right: MemoryWrite) =>
  pipe(
    figureKeyOf(left.relations),
    Option.exists((key) => Option.contains(figureKeyOf(right.relations), key)),
  );

export interface CallMirrorWritesOptions {
  readonly call: MirrorCall;
  readonly counterparts: CallCounterparts;
  readonly recordedAt: Date;
  readonly segments: ReadonlyArray<MirrorSegment>;
  readonly summary: CallSummary;
  readonly transcriptVersion: number;
}

export const callMirrorWrites = ({
  call,
  counterparts,
  recordedAt,
  segments,
  summary,
  transcriptVersion,
}: CallMirrorWritesOptions) => {
  const owners = summaryOwners(call, segments);
  const context: MirrorContext = {
    call,
    counterparts,
    originMs: timelineOrigin(call),
    owners,
    properNouns: properNounTokens([
      ...Array.filterMap(Array.fromIterable(HashMap.values(owners)), ({ name }) =>
        Option.fromNullable(name),
      ),
      ...Array.map(counterparts.all, ({ name }) => name),
    ]),
    recordedAt,
    scope: { kind: "circle", organizationId: call.organizationId, teamId: call.teamId },
    segmentsBySeq: HashMap.fromIterable(segments.map((segment) => [segment.seq, segment] as const)),
    speakerMembers: pipe(
      call.participants,
      Array.filterMap((participant) =>
        Option.map(activeMember(participant), ({ id }) => [participant.id, id] as const),
      ),
      HashMap.fromIterable,
    ),
    transcriptVersion,
  };

  return pipe(
    [
      ...agreementWrites(summary, context),
      ...ourStepWrites(summary, context),
      ...counterpartWrites(summary, context),
    ],
    Array.dedupeWith(
      (left, right) =>
        left.kind === right.kind && left.tag === right.tag && left.text === right.text,
    ),
    Array.dedupeWith(sameFigure),
  );
};
