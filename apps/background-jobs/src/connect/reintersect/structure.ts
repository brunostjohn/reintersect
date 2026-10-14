import type { ConnectObjectKind } from "@reintersect/database/generatedClient";
import type { ApplyBase } from "#connect/reintersect/types";
import { Array, Effect, Match, Option } from "effect";
import { mirrorsChatMessages } from "#connect/messages/hooks";
import { applyCardDelivery } from "#connect/reintersect/cardDelivery";
import { applyCircleStatusDelivery } from "#connect/reintersect/circleStatus";
import { applyFilingDelivery } from "#connect/reintersect/filing";
import { structureRole, structureSkipped } from "#connect/reintersect/structureRun";

const STRUCTURE_OBJECT_KINDS: ReadonlyArray<ConnectObjectKind> = ["card", "filing", "circleStatus"];

export const isStructureDelivery = ({ delivery }: Pick<ApplyBase, "delivery">) =>
  Array.contains(STRUCTURE_OBJECT_KINDS, delivery.objectKind);

export const applyStructureDelivery = Effect.fn("connect.structure.apply")(function* (
  base: ApplyBase,
) {
  const role = structureRole(base);

  if (Option.isNone(role)) return structureSkipped("not_authority");
  if (!(yield* mirrorsChatMessages(base.targetPeer))) return structureSkipped("chat_structure_off");

  return yield* Match.value(base.delivery.objectKind).pipe(
    Match.when("filing", () => applyFilingDelivery(base, role.value)),
    Match.when("card", () => applyCardDelivery(base, role.value)),
    Match.orElse(() => applyCircleStatusDelivery(base, role.value)),
  );
});
