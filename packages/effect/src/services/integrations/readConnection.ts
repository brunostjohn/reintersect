import type { MemberIntegrationProvider } from "#types/integrations";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { dbFailure } from "#services/integrations/failures";
import {
  INTEGRATION_SPECIFICS_INCLUDE,
  providerToSpecificsKey,
} from "#services/integrations/utils";

export interface ReadConnectionOptions {
  readonly memberId: string;
  readonly provider: MemberIntegrationProvider;
}

export const readConnection = Effect.fn("integrations.readConnection")(function* ({
  memberId,
  provider,
}: ReadConnectionOptions) {
  const db = yield* PrismaService;

  const specificsKey = providerToSpecificsKey(provider);

  const row = yield* db.integrationConnection
    .findFirst({
      where: { memberId, provider },
      include: INTEGRATION_SPECIFICS_INCLUDE,
    })
    .pipe(Effect.mapError(dbFailure), Effect.map(Option.fromNullable));

  return Option.flatMap(row, (connection) =>
    Option.map(Option.fromNullable(connection[specificsKey]), (specifics) => ({
      id: connection.id,
      composioConnectedAccountId: connection.composioConnectedAccountId,
      refreshFailedAt: connection.refreshFailedAt,
      metadata: connection.metadata,
      specifics,
    })),
  );
});
