import type {
  MemoryModelInput,
  MemoryNewMessageSource,
  MemoryPriorMessageSource,
} from "@reintersect/agent-memory";
import type {
  ProductionAmbiguousJoin,
  ProductionChain,
  ProductionChaining,
  ProductionLinkConfidence,
  ProductionTrace,
} from "#evals/memory/production/types";
import { createHash } from "node:crypto";
import { Array, Option, Order, pipe } from "effect";
import { EVIDENCE_LABEL } from "#memory/codingSession/source";

const CLIP_SUFFIX = " [truncated]";

const EVIDENCE_TRUNCATION = "\n[truncated]\n";

const EVIDENCE_PREFIX = `${EVIDENCE_LABEL}\n`;

const MIN_EVIDENCE_HEAD_CHARS = 100;

const EXACT_LINK_MIN_MATCHES = 2;

const BUCKET_HASH_CHARS = 16;

export const productionHash = (value: string) => createHash("sha256").update(value).digest("hex");

export const productionBucket = (modelInput: MemoryModelInput) =>
  productionHash(
    JSON.stringify({
      workspace: modelInput.workspace.name,
      owners: pipe(
        modelInput.people,
        Array.filter((person) => person.isOwner),
        Array.map((person) => `${person.handle}:${person.name}`),
        Array.sort(Order.string),
      ),
      repositories: pipe(
        modelInput.repositories,
        Array.map((repository) => `${repository.label}@${repository.defaultBranch ?? ""}`),
        Array.sort(Order.string),
      ),
    }),
  ).slice(0, BUCKET_HASH_CHARS);

const newBody = (message: MemoryNewMessageSource) =>
  message.role === "tool" && message.text.startsWith(EVIDENCE_PREFIX)
    ? message.text.slice(EVIDENCE_PREFIX.length)
    : message.text;

const evidenceHead = (text: string) => {
  const truncatedAt = text.indexOf(EVIDENCE_TRUNCATION);

  return truncatedAt === -1 ? text : text.slice(0, truncatedAt);
};

const evidenceHeadMatches = (prior: string, next: string) => {
  const head = evidenceHead(next);

  return head.length >= MIN_EVIDENCE_HEAD_CHARS && prior.startsWith(head);
};

export const priorMatchesNew = (prior: MemoryPriorMessageSource, next: MemoryNewMessageSource) => {
  if (prior.role !== next.role || prior.from !== next.from) return false;

  const clipped = prior.text.endsWith(CLIP_SUFFIX);
  const body = clipped ? prior.text.slice(0, -CLIP_SUFFIX.length) : prior.text;
  const nextBody = newBody(next);
  const textMatches = clipped ? nextBody.startsWith(body) : nextBody === body;

  return textMatches || (next.role === "tool" && evidenceHeadMatches(body, nextBody));
};

export const tailMatches = (
  priors: ReadonlyArray<MemoryPriorMessageSource>,
  previous: ReadonlyArray<MemoryNewMessageSource>,
) => {
  const compared = Math.min(priors.length, previous.length);
  const pairs = Array.zip(Array.takeRight(priors, compared), Array.takeRight(previous, compared));

  return compared > 0 && Array.every(pairs, ([prior, next]) => priorMatchesNew(prior, next))
    ? Option.some(compared)
    : Option.none<number>();
};

interface ChainCandidate {
  readonly index: number;
  readonly matched: number;
  readonly lastAtMs: number;
}

const lastTrace = (chain: ProductionChain) => Array.lastNonEmpty(chain.entries).trace;

const candidatesFor = (chains: ReadonlyArray<ProductionChain>, trace: ProductionTrace) => {
  const bucket = productionBucket(trace.modelInput);

  return Array.filterMap(chains, (chain, index) => {
    const previous = lastTrace(chain);

    if (chain.bucket !== bucket || previous.atMs > trace.atMs) return Option.none();

    return Option.map(
      tailMatches(trace.modelInput.priorMessages, previous.modelInput.newMessages),
      (matched): ChainCandidate => ({ index, matched, lastAtMs: previous.atMs }),
    );
  });
};

const linkConfidence = (candidates: ReadonlyArray<ChainCandidate>, chosen: ChainCandidate) => {
  if (candidates.length > 1) return "ambiguous" satisfies ProductionLinkConfidence;

  return chosen.matched >= EXACT_LINK_MIN_MATCHES
    ? ("exact" satisfies ProductionLinkConfidence)
    : ("weak" satisfies ProductionLinkConfidence);
};

const byLatestTail = Order.reverse(
  Order.mapInput(Order.number, (candidate: ChainCandidate) => candidate.lastAtMs),
);

const byTime = Order.combine(
  Order.mapInput(Order.number, (trace: ProductionTrace) => trace.atMs),
  Order.mapInput(Order.string, (trace: ProductionTrace) => trace.traceId),
);

interface ChainState {
  readonly chains: ReadonlyArray<ProductionChain>;
  readonly ambiguousJoins: ReadonlyArray<ProductionAmbiguousJoin>;
}

const EMPTY_CHAIN_STATE: ChainState = { chains: [], ambiguousJoins: [] };

const startChain = (state: ChainState, trace: ProductionTrace): ChainState => {
  const chain: ProductionChain = {
    bucket: productionBucket(trace.modelInput),
    start: Array.isEmptyReadonlyArray(trace.modelInput.priorMessages) ? "session_start" : "orphan",
    entries: [{ trace, link: null }],
  };

  return { ...state, chains: Array.append(state.chains, chain) };
};

const chainStep = (state: ChainState, trace: ProductionTrace): ChainState => {
  if (Array.isEmptyReadonlyArray(trace.modelInput.priorMessages)) return startChain(state, trace);

  const candidates = candidatesFor(state.chains, trace);

  return Option.match(Array.head(Array.sort(candidates, byLatestTail)), {
    onNone: () => startChain(state, trace),
    onSome: (chosen) => ({
      chains: Array.modify(state.chains, chosen.index, (chain) => ({
        ...chain,
        entries: Array.append(chain.entries, {
          trace,
          link: linkConfidence(candidates, chosen),
        }),
      })),
      ambiguousJoins:
        candidates.length > 1
          ? Array.append(state.ambiguousJoins, {
              traceId: trace.traceId,
              candidates: candidates.length,
            })
          : state.ambiguousJoins,
    }),
  });
};

export const chainProductionTraces = (traces: ReadonlyArray<ProductionTrace>): ProductionChaining =>
  Array.reduce(Array.sort(traces, byTime), EMPTY_CHAIN_STATE, chainStep);
