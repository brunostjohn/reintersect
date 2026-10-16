import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID } from "@reintersect/database";
import { Effect } from "effect";
import { vi } from "vitest";
import { seedRegistryApp } from "#apps/registry/testFixtures";
import {
  bearer,
  issueDeployToken,
  MEMBER_KEY,
  makeToolingHttpClient,
  OWNER_KEY,
  seedVersion,
  ToolingTestLayer,
} from "./testFixtures";

vi.mock("#services/index", async () => {
  const { Context: MockContext } = await import("effect");

  return {
    BetterAuth: MockContext.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

const manifestPath = (appId: string, target: string) =>
  `/v0/apps/${appId}/manifest?target=${target}`;

describe("GET /v0/apps/:appId/manifest", () => {
  it.scoped("returns the latest version of each target", () =>
    Effect.gen(function* () {
      const send = yield* makeToolingHttpClient;

      const app = yield* seedRegistryApp();

      yield* seedVersion({ appId: app.id, number: 1, status: "Superseded", name: "First" });
      const live = yield* seedVersion({
        appId: app.id,
        number: 2,
        status: "Published",
        name: "Live",
      });
      yield* seedVersion({ appId: app.id, number: 3, status: "Preview", name: "Older preview" });
      const preview = yield* seedVersion({
        appId: app.id,
        number: 4,
        status: "Preview",
        name: "Newest preview",
      });
      const production = yield* send(manifestPath(app.id, "production"), bearer(OWNER_KEY));
      const previewed = yield* send(manifestPath(app.id, "preview"), bearer(OWNER_KEY));

      expect(production.status).toBe(200);
      expect(production.body).toMatchObject({
        version: { id: live.id, number: 2 },
        manifest: { name: "Live", slug: "acme-deploys", scopes: ["replies:write"] },
      });
      expect(previewed.body).toMatchObject({
        version: { id: preview.id, number: 4 },
        manifest: { name: "Newest preview" },
      });
    }).pipe(Effect.provide(ToolingTestLayer)),
  );

  it.scoped("returns 404 when the target has no version yet", () =>
    Effect.gen(function* () {
      const send = yield* makeToolingHttpClient;

      const app = yield* seedRegistryApp();

      yield* seedVersion({ appId: app.id, number: 1, status: "Preview", name: "Draft" });
      const response = yield* send(manifestPath(app.id, "production"), bearer(OWNER_KEY));

      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({
        _tag: "ReintersectAppVersionNotFoundError",
        appId: app.id,
        target: "production",
      });
    }).pipe(Effect.provide(ToolingTestLayer)),
  );

  it.scoped("lets a deploy token read only its own app", () =>
    Effect.gen(function* () {
      const send = yield* makeToolingHttpClient;

      const app = yield* seedRegistryApp();
      const other = yield* seedRegistryApp({ slug: "other-app" });

      yield* seedVersion({ appId: app.id, number: 1, status: "Published", name: "Own" });
      yield* seedVersion({ appId: other.id, number: 1, status: "Published", name: "Other" });
      const token = yield* issueDeployToken(app.id);
      const own = yield* send(manifestPath(app.id, "production"), bearer(token));
      const foreign = yield* send(manifestPath(other.id, "production"), bearer(token));

      expect(own.status).toBe(200);
      expect(own.body).toMatchObject({ manifest: { name: "Own" } });
      expect(foreign.status).toBe(404);
      expect(foreign.body).toMatchObject({ _tag: "ReintersectAppNotFoundError" });
    }).pipe(Effect.provide(ToolingTestLayer)),
  );

  it.scoped("hides apps from members who neither own them nor administer the workspace", () =>
    Effect.gen(function* () {
      const send = yield* makeToolingHttpClient;

      const owned = yield* seedRegistryApp();
      const theirs = yield* seedRegistryApp({ slug: "fabia-app", ownerMemberId: FABIA_MEMBER_ID });

      yield* seedVersion({ appId: owned.id, number: 1, status: "Published", name: "Owned" });
      yield* seedVersion({ appId: theirs.id, number: 1, status: "Published", name: "Theirs" });
      const hidden = yield* send(manifestPath(owned.id, "production"), bearer(MEMBER_KEY));
      const own = yield* send(manifestPath(theirs.id, "production"), bearer(MEMBER_KEY));
      const admin = yield* send(manifestPath(theirs.id, "production"), bearer(OWNER_KEY));
      const missing = yield* send(manifestPath("app_missing", "production"), bearer(OWNER_KEY));
      const anonymous = yield* send(manifestPath(owned.id, "production"));
      const badTarget = yield* send(manifestPath(owned.id, "staging"), bearer(OWNER_KEY));

      expect(hidden.status).toBe(404);
      expect(own.status).toBe(200);
      expect(admin.status).toBe(200);
      expect(missing.status).toBe(404);
      expect(anonymous.status).toBe(401);
      expect(badTarget.status).toBe(400);
    }).pipe(Effect.provide(ToolingTestLayer)),
  );
});
