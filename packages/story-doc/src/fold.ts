import type { Node } from "@tiptap/pm/model";
import type {
  FoldOptions,
  FoldResult,
  FoldViewInput,
  RebaseTrial,
  ViewFoldRejectionReason,
  ViewFoldStatus,
} from "./types.ts";
import { Transform } from "@tiptap/pm/transform";
import { Array, Either, HashSet, Option, Order, pipe } from "effect";
import { applyWrite } from "#ops/index";
import { MAX_STORY_VIEW_NODE_SIZE } from "./constants.ts";
import { copiesRemovable, dropDuplicatedBlocks } from "./duplicates.ts";
import { blockIdOccurrences, normalizeCoreIds } from "./ids.ts";
import { normalizeView } from "./normalize.ts";
import { preservesHidden, widenedBlockIds } from "./preserve.ts";
import { rebaseView } from "./rebase.ts";
import { recreateSteps } from "./recreate.ts";
import { carrySplitGates } from "./splits.ts";

interface FoldViewOptions {
  readonly coreTr: Transform;
  readonly view: FoldViewInput;
  readonly options: FoldOptions;
}

interface SettleOptions {
  readonly coreTr: Transform;
  readonly view: FoldViewInput;
}

interface NarrowOptions extends SettleOptions {
  readonly widened: HashSet.HashSet<string>;
}

const DUPLICATE_DROP = { reason: "duplicateBlock" } as const;

const HIDDEN_DROP = { reason: "hiddenChanged" } as const;

const WIDENED_DROP = { reason: "gateWidened" } as const;

const TOO_LARGE: ViewFoldStatus = { _tag: "rejected", reason: "tooLarge" };

const bySigHash = Order.mapInput(Order.string, (view: FoldViewInput) => view.signature.sigHash);

const settled = ({ coreTr, view }: SettleOptions, rebased: ReturnType<typeof rebaseView>) =>
  pipe(
    Either.fromOption(
      dropDuplicatedBlocks({ before: coreTr.doc, scratch: rebased.scratch }),
      (): ViewFoldRejectionReason => "duplicateBlock",
    ),
    Either.filterOrLeft(
      () => preservesHidden({ projection: view.projection, coreTr, scratch: rebased.scratch }),
      (): ViewFoldRejectionReason => "hiddenChanged",
    ),
    Either.filterOrLeft(
      () =>
        Array.isEmptyReadonlyArray(
          widenedBlockIds({ before: coreTr.doc, after: rebased.scratch.doc }),
        ),
      (): ViewFoldRejectionReason => "gateWidened",
    ),
    Either.map((duplicates) => ({
      scratch: rebased.scratch,
      dropped: rebased.dropped + duplicates.length,
      drops: [...rebased.drops, ...Array.map(duplicates, () => DUPLICATE_DROP)],
    })),
  );

const blockIdsIn = (doc: Node) =>
  HashSet.fromIterable(Array.map(blockIdOccurrences(doc), ({ blockId }) => blockId));

const removesWidened = (widened: HashSet.HashSet<string>, { before, doc }: RebaseTrial) => {
  if (HashSet.size(widened) === 0) return false;

  const kept = blockIdsIn(doc);
  const present = blockIdsIn(before);

  return HashSet.some(
    widened,
    (blockId) => HashSet.has(present, blockId) && !HashSet.has(kept, blockId),
  );
};

const narrowedCheck =
  ({ coreTr, view, widened }: NarrowOptions) =>
  (trial: RebaseTrial) =>
    pipe(
      Option.liftPredicate(
        DUPLICATE_DROP,
        () => !copiesRemovable({ before: coreTr.doc, doc: trial.doc, mapping: trial.mapping }),
      ),
      Option.orElse(() =>
        Option.liftPredicate(
          HIDDEN_DROP,
          () => !preservesHidden({ projection: view.projection, coreTr, scratch: trial }),
        ),
      ),
      Option.orElse(() =>
        Option.liftPredicate(
          WIDENED_DROP,
          () =>
            Array.isNonEmptyReadonlyArray(
              widenedBlockIds({ before: coreTr.doc, after: trial.doc }),
            ) || removesWidened(widened, trial),
        ),
      ),
    );

const foldView = ({ coreTr, view, options }: FoldViewOptions): ViewFoldStatus => {
  if (view.projectedFrom !== options.core) return { _tag: "stale" };
  if (view.next.nodeSize > MAX_STORY_VIEW_NODE_SIZE) return TOO_LARGE;

  return Either.match(
    normalizeView({
      base: view.base,
      next: view.next,
      projection: view.projection,
      schema: options.schema,
    }),
    {
      onLeft: ({ reason }): ViewFoldStatus => ({ _tag: "invalid", reason }),
      onRight: (normalized): ViewFoldStatus => {
        const recreated = recreateSteps(view.base, normalized, { schema: options.schema });
        const rebaseOptions = {
          coreTr,
          view: { steps: recreated.transform.steps, projection: view.projection },
          signature: view.signature,
          schema: options.schema,
        };
        const whole = rebaseView(rebaseOptions);
        const attempt = Either.orElse(settled({ coreTr, view }, whole), () =>
          settled(
            { coreTr, view },
            rebaseView({
              ...rebaseOptions,
              check: narrowedCheck({
                coreTr,
                view,
                widened: HashSet.fromIterable(
                  widenedBlockIds({ before: coreTr.doc, after: whole.scratch.doc }),
                ),
              }),
            }),
          ),
        );

        return Either.match(attempt, {
          onLeft: (reason): ViewFoldStatus => ({ _tag: "rejected", reason }),
          onRight: ({ scratch, dropped, drops }): ViewFoldStatus => {
            Array.forEach(scratch.steps, (step) => coreTr.step(step));

            return { _tag: "folded", dropped, exact: recreated.exact, drops };
          },
        });
      },
    },
  );
};

export const foldPass = (options: FoldOptions): FoldResult => {
  const coreTr = new Transform(options.core);
  const views = new Map(
    Array.map(
      Array.sort(options.views, bySigHash),
      (view) => [view.signature.sigHash, foldView({ coreTr, view, options })] as const,
    ),
  );
  const splitAware = Array.map(options.writes, (write) =>
    carrySplitGates(write, { before: options.core, coreTr, newBlockId: options.newBlockId }),
  );
  const [streams, writes] = Array.mapAccum(splitAware, options.streams, (current, write) => {
    const applied = applyWrite(coreTr, write.request, {
      schema: options.schema,
      isProtected: options.isProtected,
      passGateCovers: write.passGateCovers,
      newBlockId: options.newBlockId,
      now: options.now,
      streams: current,
      absorbSource: write.absorbSource,
    });

    return [applied.streams, [write.request.origin.writeId, applied.results] as const] as const;
  });

  normalizeCoreIds(coreTr, options.newBlockId);

  return { core: coreTr.doc, changed: coreTr.docChanged, views, writes: new Map(writes), streams };
};
