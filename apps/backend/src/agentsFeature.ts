import { NotFoundError } from "@reintersect/effect/errors";
import { FeatureFlagsService } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";

const AGENTS_NAMESPACE_PREFIX = "ai.";

const NamedOperations = Schema.Array(Schema.Struct({ name: Schema.String }));
const ZeroPushBody = Schema.Struct({ mutations: NamedOperations });

const decodeZeroPushBody = Schema.decodeUnknownOption(ZeroPushBody);
const decodeZeroQueriesBody = Schema.decodeUnknownOption(NamedOperations);

const targetsAgents = (operations: ReadonlyArray<{ readonly name: string }>) =>
  operations.some(({ name }) => name.startsWith(AGENTS_NAMESPACE_PREFIX));

interface EnsureAgentsEnabledOptions {
  userId: string;
  orgId: string;
}

export const ensureAgentsEnabled = Effect.fn("agents.ensureEnabled")(function* ({
  userId,
  orgId,
}: EnsureAgentsEnabledOptions) {
  const featureFlags = yield* FeatureFlagsService;

  const enabled = yield* featureFlags.isEnabled({ flag: "agents", distinctId: userId, orgId });

  if (!enabled) return yield* new NotFoundError({ message: "Not found" });
});

export const ensureZeroPushAllowed = Effect.fn("agents.ensureZeroPushAllowed")(function* (
  body: unknown,
  options: EnsureAgentsEnabledOptions,
) {
  const decoded = decodeZeroPushBody(body);

  if (Option.isSome(decoded) && !targetsAgents(decoded.value.mutations)) return;

  yield* ensureAgentsEnabled(options);
});

export const ensureZeroQueriesAllowed = Effect.fn("agents.ensureZeroQueriesAllowed")(function* (
  body: unknown,
  options: EnsureAgentsEnabledOptions,
) {
  const decoded = decodeZeroQueriesBody(body);

  if (Option.isSome(decoded) && !targetsAgents(decoded.value)) return;

  yield* ensureAgentsEnabled(options);
});
