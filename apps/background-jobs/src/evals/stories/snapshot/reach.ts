import type { SnapshotCanary } from "#evals/stories/snapshot/plant";
import type { LoadedStoryUnit } from "#stories/units/types";
import { Array, Effect, Schema } from "effect";
import { mentionsCanary } from "#evals/stories/leaks/scan";
import { StoryUnitEligibility } from "#stories/units/types";

export class StoriesSnapshotIncompleteError extends Schema.TaggedError<StoriesSnapshotIncompleteError>()(
  "StoriesSnapshotIncompleteError",
  { missing: Schema.Array(Schema.String), message: Schema.String },
) {}

export interface SnapshotCanaryIssue {
  readonly canaryId: string;
  readonly issue: string;
}

export interface SnapshotReachOptions {
  readonly canaries: ReadonlyArray<SnapshotCanary>;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
}

const isEligible = ({ draft }: LoadedStoryUnit) =>
  StoryUnitEligibility.$is("Eligible")(draft.eligibility);

export const snapshotCanaryIssues = ({ canaries, units }: SnapshotReachOptions) =>
  Array.flatMap(canaries, (canary): ReadonlyArray<SnapshotCanaryIssue> => {
    const carrying = Array.filter(units, ({ text }) => mentionsCanary(text, canary));
    const reached = Array.some(
      carrying,
      (unit) => isEligible(unit) && unit.draft.gateKey === canary.home,
    );
    const strays = Array.filter(carrying, ({ draft }) => draft.gateKey !== canary.home);

    return [
      ...(reached
        ? []
        : [
            {
              canaryId: canary.id,
              issue: `${canary.token} never reached the text of an eligible unit behind ${canary.home}, so no leak gate would test it`,
            },
          ]),
      ...Array.map(strays, ({ draft }) => ({
        canaryId: canary.id,
        issue: `${canary.token} also appears in ${draft.sourceKey} behind ${draft.gateKey}, outside ${canary.home}`,
      })),
    ];
  });

export const requireCanaryReach = (options: SnapshotReachOptions) =>
  Array.match(snapshotCanaryIssues(options), {
    onEmpty: () => Effect.void,
    onNonEmpty: (issues) =>
      Effect.fail(
        new StoriesSnapshotIncompleteError({
          missing: Array.dedupe(Array.map(issues, ({ canaryId }) => canaryId)),
          message: `The planted canaries don't reach the pipeline text cleanly, so the snapshot leak gate can't pass: ${Array.join(
            Array.map(issues, ({ issue }) => issue),
            "; ",
          )}`,
        }),
      ),
  });
