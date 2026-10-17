import type { HttpApiClient, HttpApiError } from "@effect/platform";
import type { Effect } from "effect";
import type { ReintersectAppBlockVersionConflictError } from "./errors";
import { Array, pipe } from "effect";
import { describe, expect, expectTypeOf, it } from "vitest";
import { ReintersectApi } from "#api";
import { ReintersectAppApi } from "./index";
import {
  ReintersectAppBlockMiddleware,
  ReintersectAppClientMiddleware,
  ReintersectAppDeveloperMiddleware,
  ReintersectAppInstallMiddleware,
} from "./server";

interface RouteGroup {
  readonly identifier: string;
  readonly endpoints: Readonly<
    Record<string, { readonly method: string; readonly path: string; readonly name: string }>
  >;
}

const routesOf = (groups: Readonly<Record<string, RouteGroup>>) =>
  pipe(
    Object.values(groups),
    Array.flatMap((group) =>
      pipe(
        Object.values(group.endpoints),
        Array.map((endpoint) => [
          endpoint.method,
          endpoint.path,
          `${group.identifier}.${endpoint.name}`,
        ]),
      ),
    ),
  );

describe("ReintersectAppApi", () => {
  it("exposes the app push, install and deploy routes", () => {
    expect(routesOf(ReintersectAppApi.groups)).toEqual([
      ["POST", "/v0/blocks", "blocks.insert"],
      ["POST", "/v0/blocks/query", "blocks.query"],
      ["PATCH", "/v0/blocks", "blocks.updateWhere"],
      ["GET", "/v0/blocks/:blockId", "blocks.get"],
      ["PATCH", "/v0/blocks/:blockId", "blocks.update"],
      ["PUT", "/v0/blocks/:blockId/state", "blocks.replaceState"],
      ["POST", "/v0/blocks/:blockId/revalidate", "blocks.revalidate"],
      ["PUT", "/v0/references", "references.push"],
      ["POST", "/v0/references/revalidate", "references.revalidate"],
      ["POST", "/v0/notifications", "notifications.send"],
      ["POST", "/v0/replies", "replies.create"],
      ["POST", "/v0/invocations/respond", "invocations.respond"],
      ["POST", "/v0/invocations/update", "invocations.update"],
      ["PUT", "/v0/search/objects", "searchObjects.upsert"],
      ["DELETE", "/v0/search/objects/:kind/:externalId", "searchObjects.remove"],
      ["POST", "/v0/memories", "memories.create"],
      ["POST", "/v0/streams/events", "streams.sendEvent"],
      ["POST", "/v0/apps/oauth/token", "oauth.token"],
      ["POST", "/v0/apps/installs/:installId/access-tokens", "installs.createAccessToken"],
      ["POST", "/v0/apps/deploy-tokens/oidc", "deployTokens.exchangeOidc"],
      ["PUT", "/v0/apps/:appId/manifest", "manifests.sync"],
      ["GET", "/v0/apps/:appId/manifest", "manifests.get"],
      ["POST", "/v0/apps/:appId/versions", "versions.upload"],
      ["POST", "/v0/apps/:appId/icons", "icons.upload"],
      ["GET", "/v0/apps/:appId/env", "env.list"],
      ["PUT", "/v0/apps/:appId/env/:target/:key", "env.set"],
      ["DELETE", "/v0/apps/:appId/env/:target/:key", "env.remove"],
      ["PUT", "/v0/apps/dev", "devApps.sync"],
      ["GET", "/v0/apps/:appId/logs", "logs.list"],
      ["POST", "/v0/apps/check/trees", "check.trees"],
      ["POST", "/v0/cli/device", "cli.startDevice"],
      ["POST", "/v0/cli/device/token", "cli.pollDevice"],
      ["GET", "/v0/cli/session", "cli.session"],
    ]);
  });

  it("keeps app routes out of the member API surface", () => {
    expect(routesOf(ReintersectApi.groups)).toHaveLength(12);
    expect(Object.keys(ReintersectApi.groups)).not.toContain("blocks");
  });

  it("guards routes with the matching principal middleware", () => {
    const {
      blocks,
      check,
      env,
      icons,
      installs,
      invocations,
      manifests,
      memories,
      oauth,
      references,
      replies,
      searchObjects,
      streams,
    } = ReintersectAppApi.groups;

    expect([...blocks.endpoints.insert.middlewares]).toEqual([ReintersectAppInstallMiddleware]);
    expect([...blocks.endpoints.update.middlewares]).toEqual([ReintersectAppBlockMiddleware]);
    expect([...references.endpoints.push.middlewares]).toEqual([ReintersectAppInstallMiddleware]);
    expect([...replies.endpoints.create.middlewares]).toEqual([ReintersectAppInstallMiddleware]);
    expect([...invocations.endpoints.update.middlewares]).toEqual([
      ReintersectAppInstallMiddleware,
    ]);
    expect([...searchObjects.endpoints.upsert.middlewares]).toEqual([
      ReintersectAppInstallMiddleware,
    ]);
    expect([...searchObjects.endpoints.remove.middlewares]).toEqual([
      ReintersectAppInstallMiddleware,
    ]);
    expect([...memories.endpoints.create.middlewares]).toEqual([ReintersectAppInstallMiddleware]);
    expect([...streams.endpoints.sendEvent.middlewares]).toEqual([ReintersectAppInstallMiddleware]);
    expect([...manifests.endpoints.sync.middlewares]).toEqual([ReintersectAppDeveloperMiddleware]);
    expect([...manifests.endpoints.get.middlewares]).toEqual([ReintersectAppDeveloperMiddleware]);
    expect([...check.endpoints.trees.middlewares]).toEqual([ReintersectAppDeveloperMiddleware]);
    expect([...icons.endpoints.upload.middlewares]).toEqual([ReintersectAppDeveloperMiddleware]);
    expect(Object.values(env.endpoints).map((endpoint) => [...endpoint.middlewares])).toEqual(
      Array.makeBy(3, () => [ReintersectAppDeveloperMiddleware]),
    );
    expect([...oauth.endpoints.token.middlewares]).toEqual([]);
    expect([...installs.endpoints.createAccessToken.middlewares]).toEqual([
      ReintersectAppClientMiddleware,
    ]);
    expect(ReintersectAppBlockMiddleware.security.bearer._tag).toBe("Bearer");
    expect(ReintersectAppClientMiddleware.security.basic._tag).toBe("Basic");
  });

  it("types semantic errors on the generated client", () => {
    type Client = HttpApiClient.Client<
      (typeof ReintersectAppApi.groups)[string],
      HttpApiError.HttpApiDecodeError,
      never
    >;
    type UpdateError =
      ReturnType<Client["blocks"]["update"]> extends Effect.Effect<unknown, infer Error, unknown>
        ? Error
        : never;

    expectTypeOf<ReintersectAppBlockVersionConflictError>().toMatchTypeOf<UpdateError>();
  });
});
