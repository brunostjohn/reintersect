import type { AgentEvent, AgentTurnContext } from "@/components/agents/types";
import type { TurnEntry } from "@/lib/agents/transcriptEntries";
import type { TurnView } from "./turnView";
import { turnViewOf } from "./turnView";

interface CachedView {
  readonly inputs: ReadonlyArray<unknown>;
  readonly view: TurnView;
}

const views = new WeakMap<AgentEvent, CachedView>();

const sameInputs = (first: ReadonlyArray<unknown>, second: ReadonlyArray<unknown>) =>
  first.length === second.length && first.every((value, index) => value === second[index]);

export interface StableTurnViewOptions {
  readonly entry: TurnEntry<AgentEvent>;
  readonly rowTurn: AgentTurnContext;
  readonly viewTurn: AgentTurnContext;
}

export const stableTurnView = ({ entry, rowTurn, viewTurn }: StableTurnViewOptions) => {
  const owner = entry.head ?? entry.segments[0];

  if (owner === undefined) return turnViewOf(entry, viewTurn);

  const inputs = [
    rowTurn,
    viewTurn.liveById.get(entry.messageId),
    viewTurn.anchorsFor(entry.messageId),
    entry.messageId,
    entry.head,
    ...entry.segments,
    ...entry.eventIds,
  ];
  const cached = views.get(owner);

  if (cached !== undefined && sameInputs(cached.inputs, inputs)) return cached.view;

  const view = turnViewOf(entry, viewTurn);

  views.set(owner, { inputs, view });

  return view;
};
