import type {
  ProductionTrace,
  ProductionTraceMetadata,
  ProductionTracePayload,
} from "#evals/memory/production/types";
import { Array, Either, HashSet, Option, pipe } from "effect";
import { productionHash } from "#evals/memory/production/chain";
import { decodeProductionPayload } from "#evals/memory/production/payload";

export interface ProductionUndecodedTrace {
  readonly traceId: string;
  readonly reason: string;
}

export interface DecodedProductionTraces {
  readonly traces: ReadonlyArray<ProductionTrace>;
  readonly missingContent: number;
  readonly undecoded: ReadonlyArray<ProductionUndecodedTrace>;
  readonly workspaceExcluded: number;
  readonly ownerExcluded: number;
}

export const EMPTY_DECODED_TRACES: DecodedProductionTraces = {
  traces: [],
  missingContent: 0,
  undecoded: [],
  workspaceExcluded: 0,
  ownerExcluded: 0,
};

const NO_MEMORIES_ARRAY = "the stored output carries no memories array";

export interface DecodeProductionTracesOptions {
  readonly metadata: ReadonlyArray<ProductionTraceMetadata>;
  readonly owner: string | null;
  readonly payloads: ReadonlyArray<ProductionTracePayload>;
  readonly workspaces: ReadonlyArray<string>;
}

const ownedBy = (trace: ProductionTrace, owner: string | null) =>
  owner === null ||
  Array.some(trace.modelInput.people, (person) => person.isOwner && person.name === owner);

const decodeOne = (meta: ProductionTraceMetadata, payload: ProductionTracePayload) =>
  payload.hasMemories
    ? pipe(
        decodeProductionPayload({ payload, sourceKind: meta.sourceKind }),
        Either.map(
          (modelInput): ProductionTrace => ({
            traceId: meta.traceId,
            atMs: meta.atMs,
            sourceKind: meta.sourceKind,
            model: meta.model,
            promptVersion: meta.promptVersion,
            costUsd: meta.costUsd,
            inputTokens: meta.inputTokens,
            outputTokens: meta.outputTokens,
            memoryCount: payload.memoryCount,
            staticPromptChars: Math.max(0, payload.framingAt - 1),
            modelInput,
          }),
        ),
      )
    : Either.left(NO_MEMORIES_ARRAY);

export const decodeProductionTraces = ({
  metadata,
  owner,
  payloads,
  workspaces,
}: DecodeProductionTracesOptions) => {
  const byTraceId = new Map(Array.map(payloads, (payload) => [payload.traceId, payload] as const));

  return Array.reduce(
    metadata,
    EMPTY_DECODED_TRACES,
    (decoded, meta): DecodedProductionTraces =>
      Option.match(Option.fromNullable(byTraceId.get(meta.traceId)), {
        onNone: () => ({ ...decoded, missingContent: decoded.missingContent + 1 }),
        onSome: (payload) =>
          Either.match(decodeOne(meta, payload), {
            onLeft: (reason) => ({
              ...decoded,
              undecoded: Array.append(decoded.undecoded, { traceId: meta.traceId, reason }),
            }),
            onRight: (trace) => {
              if (!Array.contains(workspaces, trace.modelInput.workspace.name)) {
                return { ...decoded, workspaceExcluded: decoded.workspaceExcluded + 1 };
              }

              return ownedBy(trace, owner)
                ? { ...decoded, traces: Array.append(decoded.traces, trace) }
                : { ...decoded, ownerExcluded: decoded.ownerExcluded + 1 };
            },
          }),
      }),
  );
};

export const combineDecodedTraces = (
  left: DecodedProductionTraces,
  right: DecodedProductionTraces,
): DecodedProductionTraces => ({
  traces: Array.appendAll(left.traces, right.traces),
  missingContent: left.missingContent + right.missingContent,
  undecoded: Array.appendAll(left.undecoded, right.undecoded),
  workspaceExcluded: left.workspaceExcluded + right.workspaceExcluded,
  ownerExcluded: left.ownerExcluded + right.ownerExcluded,
});

export const distinctOwners = (traces: ReadonlyArray<ProductionTrace>) =>
  HashSet.size(
    HashSet.fromIterable(
      Array.map(traces, ({ modelInput }) =>
        productionHash(
          Array.join(
            Array.filterMap(modelInput.people, (person) =>
              person.isOwner ? Option.some(person.name) : Option.none(),
            ),
            "\u0000",
          ),
        ),
      ),
    ),
  );
