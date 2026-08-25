import { Duration, Effect, Option, Schema } from "effect";
import { WorkspaceSetupSessionSchema } from "#schema/integrations";
import { redisFailure, sessionMissing } from "#services/integrations/failures";
import { RedisClientService } from "#services/redis";

const WORKSPACE_SETUP_SESSION_TTL = Duration.minutes(10);

export type { WorkspaceSetupSession } from "#schema/integrations";

const setupKey = (state: string) => `reintersect::integration::workspace::setup::{${state}}`;

export interface PutWorkspaceSetupSessionOptions
  extends Schema.Schema.Type<typeof WorkspaceSetupSessionSchema> {
  readonly state: string;
}

export const putWorkspaceSetupSession = Effect.fn("workspaceIntegrations.setupSession.put")(
  function* ({ state, orgId, memberId, provider, returnTo }: PutWorkspaceSetupSessionOptions) {
    const redis = yield* RedisClientService;

    yield* redis
      .set(
        setupKey(state),
        { orgId, memberId, provider, returnTo },
        { expire: WORKSPACE_SETUP_SESSION_TTL },
      )
      .pipe(Effect.mapError(redisFailure));
  },
);

export const findWorkspaceSetupSession = Effect.fn("workspaceIntegrations.setupSession.find")(
  function* (state: string) {
    const redis = yield* RedisClientService;

    const raw = yield* redis.get(setupKey(state)).pipe(Effect.mapError(redisFailure));

    return Option.fromNullable(raw).pipe(
      Option.flatMap((value) =>
        Schema.decodeUnknownOption(Schema.parseJson(WorkspaceSetupSessionSchema))(value),
      ),
    );
  },
);

export const readWorkspaceSetupSession = Effect.fn("workspaceIntegrations.setupSession.read")(
  function* (state: string) {
    const session = yield* findWorkspaceSetupSession(state);

    return yield* session.pipe(Effect.mapError(() => sessionMissing()));
  },
);

export const clearWorkspaceSetupSession = Effect.fn("workspaceIntegrations.setupSession.clear")(
  function* (state: string) {
    const redis = yield* RedisClientService;

    yield* redis.delete(setupKey(state)).pipe(Effect.mapError(redisFailure));
  },
);
