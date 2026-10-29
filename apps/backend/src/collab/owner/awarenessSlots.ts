import type { AwarenessEntry, MirrorSlot, MirrorSlots } from "#collab/owner/awarenessTypes";
import { Array, Duration, HashMap, HashSet, Option, Order } from "effect";
import { STORY_COLLAB_AWARENESS_REFRESH_INTERVAL } from "#collab/config";
import { REMOVED_AWARENESS_JSON } from "#collab/owner/awarenessCodec";
import { DesiredState } from "#collab/owner/awarenessTypes";

const REFRESH_MILLIS = Duration.toMillis(STORY_COLLAB_AWARENESS_REFRESH_INTERVAL);

export interface DiffSlotsOptions {
  readonly slots: MirrorSlots;
  readonly desired: HashMap.HashMap<number, DesiredState>;
  readonly seenClock: (clientId: number) => Option.Option<number>;
  readonly now: number;
}

interface SlotStep {
  readonly entry: Option.Option<AwarenessEntry>;
  readonly slot: Option.Option<MirrorSlot>;
}

interface StepOptions extends Pick<DiffSlotsOptions, "seenClock" | "now"> {
  readonly clientId: number;
  readonly slot: Option.Option<MirrorSlot>;
  readonly desired: Option.Option<DesiredState>;
}

const nextClock = ({ clientId, slot, seenClock, now }: Omit<StepOptions, "desired">) =>
  Math.max(
    Option.match(slot, { onNone: () => 0, onSome: ({ clock }) => clock }) + 1,
    Option.getOrElse(seenClock(clientId), () => 0) + 1,
    now,
  );

const stepSlot = (options: StepOptions): SlotStep => {
  const { clientId, slot, desired, now } = options;
  const unchanged = { entry: Option.none(), slot };
  const due = Option.exists(slot, ({ sentAt }) => now - sentAt >= REFRESH_MILLIS);
  const clock = nextClock(options);
  const send = (json: string) => ({
    entry: Option.some({ clientId, clock, json }),
    slot: Option.some({ clock, json, sentAt: now }),
  });

  return Option.match(desired, {
    onNone: () =>
      Option.isSome(slot)
        ? {
            entry: Option.some({ clientId, clock, json: REMOVED_AWARENESS_JSON }),
            slot: Option.none(),
          }
        : unchanged,
    onSome: DesiredState.$match({
      Write: ({ json }) =>
        Option.exists(slot, (current) => current.json === json) && !due ? unchanged : send(json),
      Keep: () =>
        Option.match(
          Option.filter(slot, () => due),
          {
            onNone: () => unchanged,
            onSome: (current) => send(current.json),
          },
        ),
    }),
  });
};

export const diffSlots = ({ slots, desired, seenClock, now }: DiffSlotsOptions) => {
  const clientIds = Array.sort(
    Array.fromIterable(HashSet.union(HashMap.keySet(slots), HashMap.keySet(desired))),
    Order.number,
  );
  const steps = Array.map(
    clientIds,
    (clientId) =>
      [
        clientId,
        stepSlot({
          clientId,
          slot: HashMap.get(slots, clientId),
          desired: HashMap.get(desired, clientId),
          seenClock,
          now,
        }),
      ] as const,
  );

  return {
    entries: Array.filterMap(steps, ([, step]) => step.entry),
    slots: HashMap.fromIterable(
      Array.filterMap(steps, ([clientId, step]) =>
        Option.map(step.slot, (slot) => [clientId, slot] as const),
      ),
    ),
  };
};
