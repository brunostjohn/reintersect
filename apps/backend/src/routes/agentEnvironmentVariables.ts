import { PrismaService } from "@reintersect/database";
import {
  type AgentEnvironmentScope,
  AgentEnvironmentVariableNotFoundError,
  AgentEnvironmentVariableStoreError,
} from "@reintersect/effect/schema";
import { AgentEnvironmentVariables } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CurrentOrgAndMember } from "#middleware/org/definition";
import { AgentEnvironmentVariablesRPC } from "#rpc";
import { requireAdminOrOwner } from "./integrations.utils";

const loadScope = Effect.fn("agentEnvironmentVariables.loadScope")(function* (id: string) {
  const db = yield* PrismaService;
  const { member, org } = yield* CurrentOrgAndMember;

  const variable = yield* db.agentEnvironmentVariable
    .findUnique({ where: { id }, select: { memberId: true, organizationId: true } })
    .pipe(
      Effect.mapError(
        () =>
          new AgentEnvironmentVariableStoreError({
            operation: "load",
            message: "Environment variable storage could not load.",
          }),
      ),
    );

  if (variable?.memberId === member.id) {
    return { type: "member", id: member.id } satisfies AgentEnvironmentScope;
  }

  if (variable?.organizationId === org.id) {
    yield* requireAdminOrOwner(member);
    return { type: "organization", id: org.id } satisfies AgentEnvironmentScope;
  }

  return yield* new AgentEnvironmentVariableNotFoundError({
    id,
    message: "The environment variable was not found in this scope.",
  });
});

export const AgentEnvironmentVariablesRPCLive = AgentEnvironmentVariablesRPC.toLayer(
  Effect.gen(function* () {
    const variables = yield* AgentEnvironmentVariables;

    return {
      CreateAgentEnvironmentVariable: Effect.fn("agentEnvironmentVariables.createRpc")(function* ({
        scope,
        key,
        value,
      }) {
        const { member, org } = yield* CurrentOrgAndMember;
        const owner =
          scope === "personal"
            ? ({ type: "member", id: member.id } as const)
            : ({ type: "organization", id: org.id } as const);

        if (scope === "workspace") yield* requireAdminOrOwner(member);

        return yield* variables.create({ scope: owner, key, value });
      }),

      UpdateAgentEnvironmentVariable: Effect.fn("agentEnvironmentVariables.updateRpc")(function* ({
        id,
        key,
        replacementValue,
      }) {
        const scope = yield* loadScope(id);
        return yield* variables.update({ id, scope, key, replacementValue });
      }),

      DeleteAgentEnvironmentVariable: Effect.fn("agentEnvironmentVariables.deleteRpc")(function* ({
        id,
      }) {
        const scope = yield* loadScope(id);
        return yield* variables.delete({ id, scope });
      }),
    };
  }),
).pipe(Layer.provide(AgentEnvironmentVariables.Default));
