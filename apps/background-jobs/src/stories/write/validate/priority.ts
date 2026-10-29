import type { StoryOp } from "#stories/write/contract";
import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, DateTime, Match, Option, pipe, String } from "effect";
import { evidenceChangedAt } from "#stories/voice/credits";
import { storyOpSentences, storyStatusCites } from "#stories/write/ops";
import { isoMinute, opProblem } from "./problem.ts";
import { opTargets } from "./targets.ts";

type OverridingOp = Extract<
  StoryOp,
  { readonly kind: "ReviseBlock" | "SetStatus" | "Retitle" | "FoldHistory" | "DeleteBlock" }
>;

interface HumanEdit {
  readonly subject: string;
  readonly editedAt: DateTime.Utc;
  readonly requested: boolean;
}

const humanEdits = (ctx: StoryPassContext, op: StoryOp) => {
  const blockEdits = Array.filterMap(
    opTargets(ctx, op).blocks,
    ({ blockId, lastHumanEditAt, owner }) =>
      Option.map(
        lastHumanEditAt,
        (editedAt): HumanEdit => ({
          subject: blockId,
          editedAt,
          requested: owner === "requested",
        }),
      ),
  );
  const titleEdit =
    op.kind === "Retitle"
      ? Option.map(
          ctx.title.lastHumanEditAt,
          (editedAt): HumanEdit => ({ subject: "the title", editedAt, requested: false }),
        )
      : Option.none<HumanEdit>();
  const statusEdit = Option.liftPredicate(
    { subject: "the status", editedAt: ctx.status.phaseChangedAt, requested: false },
    () => op.kind === "SetStatus" && ctx.status.phaseSource === "person",
  );

  return [...blockEdits, ...Option.toArray(titleEdit), ...Option.toArray(statusEdit)];
};

const overridingOp = (op: StoryOp, edit: HumanEdit) =>
  Match.value(op).pipe(
    Match.discriminators("kind")({
      ReviseBlock: (revise) => Option.some<OverridingOp>(revise),
      SetStatus: (status) => Option.some<OverridingOp>(status),
      Retitle: (retitle) => Option.some<OverridingOp>(retitle),
      FoldHistory: (fold) => Option.filter(Option.some<OverridingOp>(fold), () => edit.requested),
      DeleteBlock: (remove) =>
        Option.filter(Option.some<OverridingOp>(remove), () => edit.requested),
    }),
    Match.orElse(() => Option.none<OverridingOp>()),
  );

const editedLine = ({ subject, editedAt, requested }: HumanEdit) =>
  requested
    ? `someone asked for ${subject} at ${isoMinute(editedAt)}.`
    : `a person edited ${subject} at ${isoMinute(editedAt)}.`;

const keepMessage = (op: StoryOp, edit: HumanEdit) => {
  const { subject } = edit;
  const edited = editedLine(edit);

  return Match.value(op.kind).pipe(
    Match.when(
      "RewriteNow",
      () =>
        `${edited} Leave Now as it is, or revise ${subject} with ReviseBlock, overridesHuman and evidence newer than the edit.`,
    ),
    Match.when("FoldHistory", () => `${edited} Leave it out of the fold.`),
    Match.orElse(
      () =>
        `${edited} Keep it, or revise it with ReviseBlock and overridesHuman if newer evidence contradicts it.`,
    ),
  );
};

interface EvidenceMessagesOptions {
  readonly ctx: StoryPassContext;
  readonly op: OverridingOp;
  readonly edit: HumanEdit;
}

const evidenceMessages = ({ ctx, op, edit }: EvidenceMessagesOptions) => {
  const editedAt = isoMinute(edit.editedAt);
  const contradicting = Array.dedupe(op.contradictingEvidence);
  const cited = Array.some(
    [...Array.flatMap(storyOpSentences(op), ({ cite }) => cite), ...storyStatusCites(op)],
    (key) => Array.contains(contradicting, key),
  );

  return [
    ...Array.getSomes([
      Option.liftPredicate(
        `overriding ${edit.subject} needs contradictingEvidence: evidence keys newer than the edit at ${editedAt}.`,
        () => Array.isEmptyReadonlyArray(contradicting),
      ),
      Option.liftPredicate(
        "no sentence cites the contradicting evidence. Cite it where the text changes.",
        () =>
          op.kind !== "Retitle" &&
          op.kind !== "DeleteBlock" &&
          Array.isNonEmptyReadonlyArray(contradicting) &&
          !cited,
      ),
      Option.liftPredicate(`say why the newer evidence replaces the edit to ${edit.subject}.`, () =>
        String.isEmpty(op.why.trim()),
      ),
    ]),
    ...Array.filterMap(contradicting, (key) =>
      pipe(
        Option.map(Option.fromNullable(ctx.evidence.get(key)), evidenceChangedAt),
        Option.filter((at) => DateTime.lessThanOrEqualTo(at, edit.editedAt)),
        Option.map(
          (at) =>
            `${key} is from ${isoMinute(at)}, which isn't newer than the edit to ${edit.subject} at ${editedAt}.`,
        ),
      ),
    ),
  ];
};

interface EditMessagesOptions {
  readonly ctx: StoryPassContext;
  readonly op: StoryOp;
  readonly edit: HumanEdit;
}

const editMessages = ({ ctx, op, edit }: EditMessagesOptions) =>
  Option.match(overridingOp(op, edit), {
    onNone: () => [keepMessage(op, edit)],
    onSome: (overriding) =>
      overriding.overridesHuman
        ? evidenceMessages({ ctx, op: overriding, edit })
        : [
            `${editedLine(edit)} To replace it, set overridesHuman, list evidence newer than the edit in contradictingEvidence, cite it in a sentence and say why.`,
          ],
  });

export const priorityProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.flatMap(ops, (at) =>
    Array.map(
      Array.flatMap(humanEdits(ctx, at.op), (edit) => editMessages({ ctx, op: at.op, edit })),
      (message) => opProblem({ kind: "humanEdit", at, message }),
    ),
  );
