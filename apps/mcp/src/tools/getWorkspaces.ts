import { PrismaService } from "@reintersect/database";
import { RedisClientService, S3Service } from "@reintersect/effect/services";
import { Array, Effect } from "effect";
import { widget } from "mcp-use/server";
import { createEffectTool } from "@/lib";

export const GetWorkspaces = createEffectTool(
  {
    name: "get-workspaces",
    title: "Get Workspaces",
    description: "Get all workspaces that the user is a member of",
    widget: {
      name: "get-workspaces-result",
      invoking: "Fetching workspaces...",
      invoked: "Workspaces fetched.",
    },
  },
  Effect.fn("tool.getWorkspaces")(function* (_, { auth }) {
    const db = yield* PrismaService;
    const { getFile } = yield* S3Service;
    const redis = yield* RedisClientService;

    const { userId } = auth.user;

    const lastOrg = yield* redis.get(`reintersect::{better-auth}::lastOrg::${userId}`);

    const workspaces = yield* db.organization
      .findMany({
        where: {
          members: {
            some: {
              userId,
            },
          },
        },
      })
      .pipe(
        Effect.map(
          Array.map(({ id, name, logo }) =>
            Effect.if(!!logo, {
              onTrue: () =>
                getFile({ key: logo }).pipe(Effect.andThen((imageUrl) => ({ id, name, imageUrl }))),
              onFalse: () => Effect.succeed({ id, name, imageUrl: null }),
            }),
          ),
        ),
        Effect.andThen(Effect.all),
        Effect.andThen(
          Array.map(({ id, name, imageUrl }) =>
            lastOrg && id === lastOrg
              ? { id, name, imageUrl, lastUsed: true }
              : { id, name, imageUrl },
          ),
        ),
      );

    return yield* Effect.sync(() =>
      widget({
        props: { workspaces },
      }),
    );
  }),
);
