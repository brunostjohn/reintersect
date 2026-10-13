import type { MemoryModelInput } from "@reintersect/agent-memory";
import type {
  ProductionChain,
  ProductionChainEntry,
  ProductionMergeGroup,
  ProductionSplitReason,
} from "#evals/memory/production/types";
import { scopeHandleKey } from "@reintersect/agent-memory";
import { Array, Duration, Option, pipe } from "effect";
import { sumOf } from "#evals/memory/runs/latency";
import { MEMORY_WINDOW_MAX_CHARS, MEMORY_WINDOW_MAX_EVENTS } from "#memory/watermark";

export const PRODUCTION_IDLE_SPLIT = Duration.minutes(10);

export const PRODUCTION_SPAN_SPLIT = Duration.minutes(60);

export const newMessageChars = (modelInput: MemoryModelInput) =>
  sumOf(modelInput.newMessages, (message) => message.text.length);

export const productionRosterKey = (modelInput: MemoryModelInput) =>
  JSON.stringify({
    mode: modelInput.mode,
    workspace: modelInput.workspace.name,
    people: Array.map(modelInput.people, ({ handle, name, isOwner, external }) => [
      handle,
      name,
      isOwner,
      external ?? false,
    ]),
    members: Array.map(modelInput.members, ({ handle, name }) => [handle, name]),
    circles: Array.map(modelInput.circles, ({ handle, name, isPrimary }) => [
      handle,
      name,
      isPrimary,
    ]),
    repositories: Array.map(modelInput.repositories, ({ handle, label, defaultBranch, origin }) => [
      handle,
      label,
      defaultBranch,
      origin,
    ]),
  });

type Group = readonly [ProductionChainEntry, ...ProductionChainEntry[]];

const groupEvents = (group: Group) =>
  sumOf(group, ({ trace }) => trace.modelInput.newMessages.length);

const groupChars = (group: Group) => sumOf(group, ({ trace }) => newMessageChars(trace.modelInput));

export const productionSplitReason = (
  group: Group,
  next: ProductionChainEntry,
): Option.Option<ProductionSplitReason> => {
  const first = Array.headNonEmpty(group).trace;
  const last = Array.lastNonEmpty(group).trace;
  const checks: ReadonlyArray<readonly [ProductionSplitReason, boolean]> = [
    ["idle", next.trace.atMs - last.atMs >= Duration.toMillis(PRODUCTION_IDLE_SPLIT)],
    ["span", next.trace.atMs - first.atMs > Duration.toMillis(PRODUCTION_SPAN_SPLIT)],
    [
      "events",
      groupEvents(group) + next.trace.modelInput.newMessages.length > MEMORY_WINDOW_MAX_EVENTS,
    ],
    ["chars", groupChars(group) + newMessageChars(next.trace.modelInput) > MEMORY_WINDOW_MAX_CHARS],
    ["roster", productionRosterKey(last.modelInput) !== productionRosterKey(next.trace.modelInput)],
  ];

  return pipe(
    Array.findFirst(checks, ([, split]) => split),
    Option.map(([reason]) => reason),
  );
};

interface MergeState {
  readonly closed: ReadonlyArray<ProductionMergeGroup>;
  readonly open: Group;
  readonly openIncludesHead: boolean;
}

export const mergeProductionChain = (
  chain: ProductionChain,
): ReadonlyArray<ProductionMergeGroup> => {
  const [head, ...rest] = chain.entries;
  const initial: MergeState = { closed: [], open: [head], openIncludesHead: true };
  const merged = Array.reduce(
    rest,
    initial,
    (state, entry): MergeState =>
      Option.match(productionSplitReason(state.open, entry), {
        onNone: () => ({ ...state, open: Array.append(state.open, entry) }),
        onSome: (splitReason) => ({
          closed: Array.append(state.closed, {
            entries: state.open,
            includesHead: state.openIncludesHead,
            splitReason,
          }),
          open: [entry],
          openIncludesHead: false,
        }),
      }),
  );

  return Array.append(merged.closed, {
    entries: merged.open,
    includesHead: merged.openIncludesHead,
    splitReason: "chain_end",
  });
};

const existingMemoryKey = (memory: MemoryModelInput["existingMemories"][number]) =>
  JSON.stringify([memory.text, memory.kind, scopeHandleKey(memory.scope), memory.status]);

export const mergeProductionModelInputs = (
  inputs: readonly [MemoryModelInput, ...MemoryModelInput[]],
): MemoryModelInput => {
  const first = Array.headNonEmpty(inputs);
  const latest = Array.lastNonEmpty(inputs);
  const existingMemories = pipe(
    inputs,
    Array.flatMap((input) => input.existingMemories),
    Array.dedupeWith((left, right) => existingMemoryKey(left) === existingMemoryKey(right)),
    Array.map((memory, index) => ({ ...memory, handle: `e${index + 1}` })),
  );
  const newMessages = pipe(
    inputs,
    Array.flatMap((input) => input.newMessages),
    Array.map((message, index) => ({ ...message, handle: `s${index + 1}` })),
  );

  return {
    mode: first.mode,
    currentDate: latest.currentDate,
    workspace: latest.workspace,
    people: latest.people,
    peopleProfiles: latest.peopleProfiles,
    members: latest.members,
    circles: latest.circles,
    repositories: latest.repositories,
    existingMemories,
    priorMessages: first.priorMessages,
    newMessages,
  };
};
