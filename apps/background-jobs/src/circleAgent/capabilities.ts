import type { CircleAgentCapabilities } from "./contextTypes";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { memoryExtrasEnabled } from "#memory/extrasFlag";
import { evaluateOrganizationFlag, memoryEnabled } from "#memory/flag";

const DECISIONS_FLAG = "decisions";

interface CapabilityOptions {
  readonly organizationId: string;
  readonly userId?: string;
}

export const loadCircleAgentCapabilities = Effect.fn("circleAgent.capabilities")(function* (
  options: CapabilityOptions,
) {
  const [memory, memoryExtras, decisions] = yield* Effect.all(
    [
      memoryEnabled(options),
      memoryExtrasEnabled(options),
      evaluateOrganizationFlag({ flag: DECISIONS_FLAG, ...options }),
    ],
    { concurrency: "unbounded" },
  );

  return {
    memory,
    memoryExtras: memory && memoryExtras,
    decisions,
  } satisfies Omit<CircleAgentCapabilities, "pin">;
});

interface CanPinOptions {
  readonly circleId: string;
  readonly memberId: string;
}

export const circleAgentCanPin = Effect.fn("circleAgent.canPin")(function* ({
  circleId,
  memberId,
}: CanPinOptions) {
  const db = yield* PrismaService;

  const manager = yield* db.teamMember.findFirst({
    where: { teamId: circleId, memberId, disabled: false, role: { in: ["owner", "admin"] } },
    select: { id: true },
  });

  return manager !== null;
});
