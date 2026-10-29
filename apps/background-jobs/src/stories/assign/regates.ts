import type { RegateScope } from "#stories/regate/types";
import type { CascadeUnit, HeldSourceRow, HeldUnitGate, RegatesOfOptions } from "./types.ts";
import {
  agentChatStoryGate,
  ParsedStoryGate,
  parseStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { heldCheck, needsNarrowing, safeGates } from "#stories/regate/narrow";
import { scopeKey } from "#stories/regate/requests";
import { storyRowGate } from "#stories/write/passes";

const scopeOfUnit = (unit: CascadeUnit, gate: StoryGate) =>
  unit.kind === "agentChat"
    ? Option.some<RegateScope>({ _tag: "agentChat", agentConversationId: unit.sourceId })
    : ParsedStoryGate.$match(parseStoryGate(gate), {
        Circle: ({ teamId }) => Option.some<RegateScope>({ _tag: "circle", teamId }),
        Pair: () => Option.none<RegateScope>(),
        AgentChat: () => Option.none<RegateScope>(),
        Member: () => Option.none<RegateScope>(),
      });

export const heldUnitGates = (
  rows: ReadonlyArray<HeldSourceRow>,
  units: ReadonlyArray<CascadeUnit>,
) => {
  const unitsByKey = HashMap.fromIterable(
    Array.map(units, (unit) => [unit.unitKey, unit] as const),
  );

  return Array.filterMap(rows, ({ sourceKey, gateKey }) =>
    Option.map(HashMap.get(unitsByKey, sourceKey), (unit): HeldUnitGate => ({ gateKey, unit })),
  );
};

export const regatesOf = Effect.fn("stories.assign.regates")(function* ({
  organizationId,
  held,
}: RegatesOfOptions) {
  const candidates = Array.filterMap(held, ({ gateKey, unit }) =>
    Option.flatMap(unit.gate, (gate) =>
      Option.map(scopeOfUnit(unit, gate), (scope) => ({
        scope,
        held: Option.getOrNull(storyRowGate(gateKey)),
        gate,
        target: unit.kind === "agentChat" ? agentChatStoryGate(unit.sourceId) : gate,
      })),
    ),
  );

  const safe = yield* safeGates({ organizationId, checks: Array.filterMap(candidates, heldCheck) });

  return pipe(
    candidates,
    Array.filterMap(({ scope, ...gates }) =>
      Option.liftPredicate({ organizationId, scope }, () => needsNarrowing({ ...gates, safe })),
    ),
    Array.dedupeWith((left, right) => scopeKey(left.scope) === scopeKey(right.scope)),
  );
});
