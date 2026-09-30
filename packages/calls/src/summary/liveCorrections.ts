import type { CallSummary, CallSummaryNextStep } from "#schema/summary";
import type { CallSummaryInput, CallSummaryLiveItem } from "./types";
import { Array, Option, pipe, Record } from "effect";

interface ApplyLiveCorrectionsOptions {
  readonly summary: CallSummary;
  readonly input: Pick<CallSummaryInput, "liveItems" | "struckLiveItems">;
}

const cite = (item: CallSummaryLiveItem) => `s${item.seq}`;

const isCommitment = (item: CallSummaryLiveItem) => item.kind === "note" || item.kind === "action";

const settledOwners = (liveItems: readonly CallSummaryLiveItem[]) =>
  new Map(
    pipe(
      Array.filter(liveItems, isCommitment),
      Array.groupBy(cite),
      Record.values,
      Array.filterMap((atCite) =>
        pipe(
          Option.liftPredicate(atCite, (group) => group.length === 1),
          Option.map(Array.headNonEmpty),
          Option.filter((item) => item.kind === "action" && item.ownerSetOnCall),
          Option.flatMap((item) =>
            Option.map(
              Option.fromNullable(item.ownerHandle),
              (owner) => [cite(item), owner] as const,
            ),
          ),
        ),
      ),
    ),
  );

const settledOwnerOf = (step: CallSummaryNextStep, owners: ReadonlyMap<string, string>) =>
  pipe(
    Option.liftPredicate(step.cites, (cites) =>
      Array.every(cites, (stepCite) => owners.has(stepCite)),
    ),
    Option.map((cites) =>
      Array.dedupe(Array.filterMap(cites, (stepCite) => Option.fromNullable(owners.get(stepCite)))),
    ),
    Option.filter((found) => found.length === 1),
    Option.flatMap(Array.head),
  );

export const applyLiveCorrections = ({ summary, input }: ApplyLiveCorrectionsOptions) => {
  const owners = settledOwners(input.liveItems);
  const heard = new Set(Array.map(input.liveItems, cite));
  const struck = new Set(Array.map(Array.filter(input.struckLiveItems, isCommitment), cite));
  const fromStruckOnly = (step: CallSummaryNextStep) =>
    Array.some(step.cites, (stepCite) => struck.has(stepCite)) &&
    !Array.some(step.cites, (stepCite) => heard.has(stepCite));

  return {
    ...summary,
    nextSteps: pipe(
      summary.nextSteps,
      Array.filter((step) => !fromStruckOnly(step)),
      Array.map((step) =>
        Option.match(settledOwnerOf(step, owners), {
          onNone: () => step,
          onSome: (owner) => ({ ...step, owner }),
        }),
      ),
    ),
  };
};
