import type { ConnectedToolsSearchActor } from "@reintersect/effect/services";
import type { LoadUnpromptedConnectionsOptions } from "./connections";
import type { CircleAgentConnections } from "./turnRunTypes";
import type { CommitUnpromptedChoiceOptions } from "./unpromptedFinish";
import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import { Context, Effect, Layer } from "effect";
import { evaluateOrganizationFlag } from "#memory/flag";
import { loadUnpromptedConnections, unpromptedConnectionActor } from "./connections";
import { type LoadUnpromptedContextOptions, loadUnpromptedContext } from "./unpromptedContext";
import { commitUnpromptedChoice } from "./unpromptedFinish";
import { CircleAgentUnpromptedWritesLive } from "./unpromptedWrites";

export interface UnpromptedConnections {
  readonly connections: CircleAgentConnections;
  readonly actor: ConnectedToolsSearchActor;
}

export const loadUnpromptedConnectionTools = Effect.fn("circleAgent.unprompted.connections")(
  function* (options: LoadUnpromptedConnectionsOptions) {
    const [connections, actor] = yield* Effect.all(
      [loadUnpromptedConnections(options), unpromptedConnectionActor(options)],
      { concurrency: 2 },
    );

    return { connections, actor } satisfies UnpromptedConnections;
  },
);

export const circleAgentEnabledForOrganization = (organizationId: string) =>
  evaluateOrganizationFlag({ flag: CIRCLE_AGENT_FLAG, organizationId });

type ContextEffect = ReturnType<typeof loadUnpromptedContext>;

type CommitEffect = ReturnType<typeof commitUnpromptedChoice>;

export interface CircleAgentUnpromptedStepsService {
  readonly agentEnabled: (organizationId: string) => Effect.Effect<boolean>;
  readonly loadContext: (
    options: LoadUnpromptedContextOptions,
  ) => Effect.Effect<Effect.Effect.Success<ContextEffect>, Effect.Effect.Error<ContextEffect>>;
  readonly loadConnections: (
    options: LoadUnpromptedConnectionsOptions,
  ) => Effect.Effect<UnpromptedConnections>;
  readonly commit: (
    options: CommitUnpromptedChoiceOptions,
  ) => Effect.Effect<Effect.Effect.Success<CommitEffect>, Effect.Effect.Error<CommitEffect>>;
}

export class CircleAgentUnpromptedSteps extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentUnpromptedSteps",
)<CircleAgentUnpromptedSteps, CircleAgentUnpromptedStepsService>() {}

type UnpromptedStepsServices =
  | Effect.Effect.Context<ReturnType<typeof circleAgentEnabledForOrganization>>
  | Effect.Effect.Context<ContextEffect>
  | Effect.Effect.Context<ReturnType<typeof loadUnpromptedConnectionTools>>
  | Effect.Effect.Context<CommitEffect>;

export const CircleAgentUnpromptedStepsLive = Layer.effect(
  CircleAgentUnpromptedSteps,
  Effect.gen(function* () {
    const services = yield* Effect.context<UnpromptedStepsServices>();

    return {
      agentEnabled: (organizationId) =>
        Effect.provide(circleAgentEnabledForOrganization(organizationId), services),
      loadContext: (options) => Effect.provide(loadUnpromptedContext(options), services),
      loadConnections: (options) =>
        Effect.provide(loadUnpromptedConnectionTools(options), services),
      commit: (options) => Effect.provide(commitUnpromptedChoice(options), services),
    } satisfies CircleAgentUnpromptedStepsService;
  }),
).pipe(Layer.provide(CircleAgentUnpromptedWritesLive));
