import type { HttpBody } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CodeStorage, CodeStorageUnavailableError } from "@reintersect/effect/services";
import { CodeStorageTest, PosthogTest } from "@reintersect/effect/test";
import { Chunk, Effect, Stream } from "effect";
import { vi } from "vitest";
import { downloadAppSource } from "./sourceDownload";
import {
  actingAs,
  MEMBER,
  OWNER,
  RegistryTestLayer,
  SOURCE_SLUG,
  seedCodeStorageSource,
  seedGithubSource,
  seedRegistryApp,
} from "./testFixtures";

vi.mock("./flag", () => ({
  integrationsEnabled: () => Effect.succeed(true),
}));

const decoder = new TextDecoder();

const downloadAs = (member: typeof OWNER, appId: string) =>
  downloadAppSource(appId).pipe(Effect.provide(actingAs(member)));

const readBody = (body: HttpBody.HttpBody) =>
  body._tag === "Stream"
    ? Stream.runCollect(body.stream).pipe(
        Effect.map((chunks) =>
          Chunk.toArray(chunks)
            .map((bytes) => decoder.decode(bytes))
            .join(""),
        ),
      )
    : Effect.succeed("");

const downloadedEvents = PosthogTest.pipe(
  Effect.flatMap((posthog) => posthog.getCapturedEvents),
  Effect.map((events) => events.filter(({ event }) => event === "app_source_downloaded")),
);

describe("GET /apps/:appId/source.tar.gz", () => {
  it.effect("streams the default branch as an attachment and records the download once", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });
      const repository = yield* seedCodeStorageSource({ appId: app.id });

      const response = yield* downloadAs(OWNER, app.id);

      expect(yield* downloadedEvents).toHaveLength(0);

      const body = yield* readBody(response.body);

      expect(response.status).toBe(200);
      expect(response.headers["content-disposition"]).toBe(
        `attachment; filename="${SOURCE_SLUG}-source.tar.gz"`,
      );
      expect(response.headers["cache-control"]).toBe("private, no-store");
      expect(body).toMatch(/^archive:.+@main$/);
      expect(body).toContain(repository.id);
      expect(yield* downloadedEvents).toMatchObject([
        { properties: { app_id: app.id, provider: "code_storage" } },
      ]);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("answers 404 for sources on GitHub, empty sources and apps without one", () =>
    Effect.gen(function* () {
      const onGithub = yield* seedRegistryApp({ slug: SOURCE_SLUG });
      const empty = yield* seedRegistryApp({ slug: "empty-source" });
      const bare = yield* seedRegistryApp({ slug: "bare-app" });

      yield* seedGithubSource({ appId: onGithub.id, name: SOURCE_SLUG });
      yield* seedCodeStorageSource({ appId: empty.id, headSha: null });

      const statuses = yield* Effect.forEach([onGithub, empty, bare], ({ id }) =>
        downloadAs(OWNER, id).pipe(Effect.map(({ status }) => status)),
      );

      expect(statuses).toStrictEqual([404, 404, 404]);
      expect(yield* downloadedEvents).toHaveLength(0);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect(
    "answers before streaming: 404 when code.storage lost the source, 502 when it fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const storage = yield* CodeStorage;
        const codeStorage = yield* CodeStorageTest;

        const lost = yield* seedRegistryApp({ slug: SOURCE_SLUG });
        const failing = yield* seedRegistryApp({ slug: "failing-source" });
        const lostSource = yield* seedCodeStorageSource({ appId: lost.id });

        yield* seedCodeStorageSource({ appId: failing.id });

        const { codeStorageName } = yield* db.hostedRepository.findUniqueOrThrow({
          where: { id: lostSource.id },
          select: { codeStorageName: true },
        });

        yield* storage.deleteRepository(codeStorageName ?? "");

        const missing = yield* downloadAs(OWNER, lost.id);

        yield* codeStorage.failNext(
          "archive",
          new CodeStorageUnavailableError({
            operation: "archive",
            reason: "network",
            message: "code.storage archive did not complete",
          }),
        );

        const unavailable = yield* downloadAs(OWNER, failing.id);

        expect(missing.status).toBe(404);
        expect(unavailable.status).toBe(502);
        expect(yield* downloadedEvents).toHaveLength(0);
      }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("refuses members who don't manage the app", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp({ slug: SOURCE_SLUG });

      yield* seedCodeStorageSource({ appId: app.id });

      const response = yield* downloadAs(MEMBER, app.id);

      expect(response.status).toBe(403);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );
});
