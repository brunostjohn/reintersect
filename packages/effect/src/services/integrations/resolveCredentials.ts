import type { IntegrationProvider } from "@reintersect/database";
import type { IntegrationAdapter } from "#services/integrations/adapters/index";
import { Effect, Option } from "effect";
import { readConnection } from "#services/integrations/readConnection";
import { refreshCredentials } from "#services/integrations/refreshCredentials";

export interface ResolveCredentialsOptions<P extends IntegrationProvider> {
  readonly memberId: string;
  readonly provider: P;
  readonly adapter: IntegrationAdapter<P>;
}

export const resolveCredentials = Effect.fn("integrations.resolveCredentials")(function* <
  P extends IntegrationProvider,
>({ memberId, provider, adapter }: ResolveCredentialsOptions<P>) {
  const connection = yield* readConnection({ memberId, provider });

  if (Option.isNone(connection)) return Option.none();

  const { id, metadata, specifics } = connection.value;

  const shouldRefresh = yield* adapter.needsRefresh(specifics);

  if (!shouldRefresh) return Option.some({ connectionId: id, metadata, specifics });

  const refreshed = yield* refreshCredentials({
    memberId,
    provider,
    adapter,
    connectionId: id,
    specifics,
  });

  return Option.some({
    connectionId: refreshed.connectionId,
    metadata,
    specifics: refreshed.specifics,
  });
});
