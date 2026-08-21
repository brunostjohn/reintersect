import type { McpWorkspaceBinding } from "#mcp/types";
import { KeyValueStore } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { RedisClientService, RedisKeyValueStoreLayer } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { DbError, UnauthorizedError } from "#errors/index";
import { McpWorkspaceBindingSchema } from "#mcp/schema/index";
import {
  activeMember,
  bindingKey,
  cacheBinding,
  clearBinding,
  persist,
  seed,
} from "#mcp/services/workspaceUtils";

export class McpWorkspace extends Effect.Service<McpWorkspace>()(
  "@reintersect/backend/mcp/McpWorkspace",
  {
    dependencies: [PrismaService.Default, RedisClientService.Default, RedisKeyValueStoreLayer],
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const redis = yield* RedisClientService;
      const kv = yield* KeyValueStore.KeyValueStore;

      const bindingStore = kv.forSchema(McpWorkspaceBindingSchema);

      return {
        resolve: Effect.fn("mcpWorkspace.resolve")(function* (userId: string, clientId: string) {
          const cached = yield* bindingStore.get(bindingKey(userId, clientId)).pipe(
            Effect.catchAll((error) =>
              Effect.logDebug("Failed to read cached workspace binding", {
                cause: error,
              }).pipe(Effect.as(Option.none<McpWorkspaceBinding>())),
            ),
          );

          if (Option.isSome(cached)) {
            return cached;
          }

          const selection = yield* db.mcpWorkspaceSelection
            .findUnique({ where: { userId_clientId: { userId, clientId } } })
            .pipe(
              Effect.mapError(
                (originalError) =>
                  new DbError({ message: "Failed to read workspace selection", originalError }),
              ),
              Effect.map(Option.fromNullable),
            );

          const selectedMember = yield* selection.pipe(
            Option.match({
              onNone: () => Effect.succeedNone,
              onSome: ({ organizationId }) =>
                activeMember(userId, organizationId).pipe(Effect.provideService(PrismaService, db)),
            }),
          );

          if (Option.isSome(selectedMember)) {
            const binding = {
              userId,
              memberId: selectedMember.value.id,
              orgId: selectedMember.value.organizationId,
            };

            yield* cacheBinding(clientId, binding).pipe(
              Effect.provideService(RedisClientService, redis),
            );

            return Option.some(binding);
          }

          const seeded = yield* seed(userId).pipe(
            Effect.provideService(PrismaService, db),
            Effect.provideService(RedisClientService, redis),
          );

          if (Option.isNone(seeded)) {
            return Option.none<McpWorkspaceBinding>();
          }

          const binding = {
            userId,
            memberId: seeded.value.id,
            orgId: seeded.value.organizationId,
          };

          yield* persist(clientId, binding).pipe(
            Effect.provideService(RedisClientService, redis),
            Effect.provideService(PrismaService, db),
          );

          return Option.some(binding);
        }),
        set: Effect.fn("mcpWorkspace.set")(function* (options: {
          userId: string;
          clientId: string;
          organizationId: string;
        }) {
          const member = yield* activeMember(options.userId, options.organizationId).pipe(
            Effect.provideService(PrismaService, db),
            Effect.flatMap(
              Option.match({
                onNone: () =>
                  new UnauthorizedError({
                    message: "You are not an active member of this workspace",
                  }),
                onSome: Effect.succeed,
              }),
            ),
          );

          const binding = {
            userId: options.userId,
            memberId: member.id,
            orgId: member.organizationId,
          };

          yield* persist(options.clientId, binding).pipe(
            Effect.provideService(RedisClientService, redis),
            Effect.provideService(PrismaService, db),
          );

          return {
            ...binding,
            orgName: member.organization.name,
          };
        }),
        clear: Effect.fn("mcpWorkspace.clear")(function* (options: {
          userId: string;
          clientId: string;
        }) {
          yield* clearBinding(options.userId, options.clientId).pipe(
            Effect.provideService(RedisClientService, redis),
          );
        }),
      };
    }),
  },
) {}
