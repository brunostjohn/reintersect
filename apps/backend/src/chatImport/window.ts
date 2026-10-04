import type { ConnectorHistoryDays } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { clampImportWindow } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { DbError } from "#errors/index";
import { BILLABLE_SUBSCRIPTION_STATUSES } from "#schema/index";

export const CHAT_IMPORT_DEFAULT_WINDOW_DAYS = 90;

export interface PlanImportWindowOptions {
  readonly organizationId: string;
  readonly days: ConnectorHistoryDays;
}

export const planImportWindow = Effect.fn("chatImport.planWindow")(function* ({
  organizationId,
  days,
}: PlanImportWindowOptions) {
  const db = yield* PrismaService;

  const billable = yield* db.subscription
    .findFirst({
      where: { referenceId: organizationId, status: { in: [...BILLABLE_SUBSCRIPTION_STATUSES] } },
      select: { id: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the workspace plan" })));

  return clampImportWindow({ days, paid: billable !== null });
});
