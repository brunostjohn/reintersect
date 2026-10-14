import type { DmTaskLogOutcome } from "@reintersect/database/generatedClient";
import type { PromiseAnswer } from "./prompt.ts";
import type { PromiseSettlement } from "./types.ts";
import { Array, Match, Option } from "effect";
import { settleDmTask } from "#dmExtras/taskLog";

export interface PromiseChangeCounts {
  readonly revised: number;
  readonly withdrawn: number;
  readonly released: number;
}

export interface CreatedPromise {
  readonly id: string;
  readonly sourceKey: string;
}

export interface PromiseTaskOutcomeOptions {
  readonly answer: Option.Option<PromiseAnswer>;
  readonly settlement: PromiseSettlement;
  readonly created: ReadonlyArray<CreatedPromise>;
  readonly changes: PromiseChangeCounts;
  readonly minConfidence: number;
}

export const promiseTaskOutcome = ({
  answer,
  settlement,
  created,
  changes,
  minConfidence,
}: PromiseTaskOutcomeOptions) => {
  const belowCutoff = Array.filterMap(
    Option.match(answer, { onNone: () => [], onSome: ({ promises }) => promises }),
    ({ key, messageId, confidence, replaces }) =>
      Option.liftPredicate(
        { key, messageId, confidence },
        () => confidence < minConfidence && replaces === null,
      ),
  );
  const proposed = {
    promises: settlement.promises.length,
    revisions: settlement.revisions.length,
    withdrawals: settlement.withdrawals.length,
    releases: settlement.releases.length,
  };
  const counts = {
    written: created.length + changes.revised + changes.withdrawn + changes.released,
    proposed: proposed.promises + proposed.revisions + proposed.withdrawals + proposed.releases,
    ignored: settlement.ignored.length,
    belowCutoff: belowCutoff.length,
  };
  const outcome = Match.value(counts).pipe(
    Match.when(
      ({ written }) => written > 0,
      (): DmTaskLogOutcome => "applied",
    ),
    Match.when(
      ({ proposed: total }) => total > 0,
      (): DmTaskLogOutcome => "skipped",
    ),
    Match.when(
      ({ ignored }) => ignored > 0,
      (): DmTaskLogOutcome => "ignoredChange",
    ),
    Match.when(
      ({ belowCutoff: below }) => below > 0,
      (): DmTaskLogOutcome => "belowCutoff",
    ),
    Match.orElse((): DmTaskLogOutcome => "applied"),
  );

  return {
    outcome,
    decision: { created, ...changes, proposed, ignored: settlement.ignored, belowCutoff },
  };
};

export interface SettlePromiseTaskOptions extends PromiseTaskOutcomeOptions {
  readonly logId: string;
}

export const settlePromiseTask = ({ logId, ...options }: SettlePromiseTaskOptions) =>
  settleDmTask({ logId, ...promiseTaskOutcome(options) });
