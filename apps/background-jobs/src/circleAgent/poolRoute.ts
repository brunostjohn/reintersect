import type { ModelProvider } from "@reintersect/database";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { PoolAccountSelection } from "@reintersect/effect/services";
import type { MemorySubscriptionServices } from "#memory/types";
import type {
  CircleAgentModelRoute,
  CircleAgentModelSetting,
  CircleAgentModelSettings,
  CircleAgentModelSource,
} from "./loopTypes";
import { PrismaService } from "@reintersect/database";
import {
  listPoolModels,
  modelFamily,
  readWorkspacePool,
  selectPoolAccounts,
} from "@reintersect/effect/services";
import { Array, Effect, type HashSet, Option } from "effect";
import {
  CIRCLE_AGENT_MODEL_PREFERENCE,
  circleAgentReasoningEffort,
  pickCircleAgentModel,
} from "./modelPreference";

export const firstRoute = <A, E, R>(
  items: Iterable<A>,
  route: (item: A) => Effect.Effect<Option.Option<CircleAgentModelRoute>, E, R>,
) =>
  Effect.reduce(items, Option.none<CircleAgentModelRoute>(), (found, item) =>
    Option.isSome(found) ? Effect.succeed(found) : route(item),
  );

export const workspaceSetting = (settings: CircleAgentModelSettings, provider: ModelProvider) =>
  Array.findFirst(settings.workspaceModels, (row) => row.provider === provider);

export interface PoolRouteOptions {
  readonly organizationId: string;
  readonly provider: ModelProvider;
  readonly configured: Option.Option<CircleAgentModelSetting>;
  readonly exclude: HashSet.HashSet<string>;
}

interface PoolRouteChoice {
  readonly selection: PoolAccountSelection;
  readonly model: ModelDetails;
  readonly source: Extract<CircleAgentModelSource, "workspace" | "default">;
  readonly stored: ReasoningEffort | null;
}

export const poolRoute = Effect.fn("circleAgent.model.pool")(function* ({
  organizationId,
  provider,
  configured,
  exclude,
}: PoolRouteOptions) {
  const services = yield* Effect.context<MemorySubscriptionServices>();

  const intended = Option.match(configured, {
    onNone: () => CIRCLE_AGENT_MODEL_PREFERENCE[provider][0],
    onSome: ({ modelId }) => modelId,
  });
  const candidates = yield* selectPoolAccounts({
    organizationId,
    provider,
    family: modelFamily(provider, intended),
    exclude,
  });
  const listed = yield* Effect.cachedFunction(({ owner, accountId }: PoolAccountSelection) =>
    listPoolModels({ owner, provider, accountId }),
  );
  const route = ({ selection, model, source, stored }: PoolRouteChoice): CircleAgentModelRoute => ({
    kind: "subscription",
    model,
    modelProvider: provider,
    reasoningEffort: circleAgentReasoningEffort(model, stored),
    services,
    owner: selection.owner,
    accountId: Option.some(selection.accountId),
    modelOwner: selection.kind,
    source,
  });

  const configuredRoute = yield* Option.match(configured, {
    onNone: () => Effect.succeedNone,
    onSome: ({ modelId, reasoningEffort }) =>
      firstRoute(candidates, (selection) =>
        Effect.map(listed(selection), (models) =>
          Option.map(
            Array.findFirst(models, ({ id }) => id === modelId),
            (model) => route({ selection, model, source: "workspace", stored: reasoningEffort }),
          ),
        ),
      ),
  });
  const picked = yield* Option.match(configuredRoute, {
    onSome: (found) => Effect.succeedSome(found),
    onNone: () =>
      firstRoute(candidates, (selection) =>
        Effect.map(listed(selection), (models) =>
          Option.map(
            pickCircleAgentModel({ provider, models, configured: Option.none() }),
            (model) => route({ selection, model, source: "default", stored: null }),
          ),
        ),
      ),
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.model.pool_candidates": candidates.length,
    "circle_agent.model.pool_picked": Option.isSome(picked),
    "circle_agent.model.pool_kind": Option.match(picked, {
      onNone: () => "none",
      onSome: ({ modelOwner }) => modelOwner,
    }),
    "circle_agent.model.pool_source": Option.match(picked, {
      onNone: () => "none",
      onSome: ({ source }) => source,
    }),
    "circle_agent.model.pool_account_id": Option.match(picked, {
      onNone: () => "none",
      onSome: ({ accountId }) => Option.getOrElse(accountId, () => "none"),
    }),
  });

  return picked;
});

export interface FirstPoolRouteOptions {
  readonly organizationId: string;
  readonly settings: CircleAgentModelSettings;
  readonly exclude: HashSet.HashSet<string>;
}

export const firstPoolRoute = ({ organizationId, settings, exclude }: FirstPoolRouteOptions) =>
  firstRoute(settings.providers, (provider) =>
    poolRoute({
      organizationId,
      provider,
      configured: workspaceSetting(settings, provider),
      exclude,
    }),
  );

export const poolGap = Effect.fn("circleAgent.model.poolGap")(function* (organizationId: string) {
  const db = yield* PrismaService;

  const healthy = yield* readWorkspacePool({ organizationId });

  if (Array.isNonEmptyReadonlyArray(healthy)) return "pool_limited" as const;

  const [owned, shared] = yield* Effect.all(
    [
      db.thirdPartyModelAuth.count({ where: { organizationId } }),
      db.workspaceModelShare.count({ where: { organizationId } }),
    ],
    { concurrency: "unbounded" },
  );
  const gap = owned + shared > 0 ? ("pool_lapsed" as const) : ("pool_empty" as const);

  yield* Effect.annotateCurrentSpan({ "circle_agent.model.pool_gap": gap });

  return gap;
});
