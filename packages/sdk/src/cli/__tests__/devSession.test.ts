import type { CliProject } from "#cli/project";
import type { RecordedRequest } from "./fixtures";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option, Redacted } from "effect";
import { makeCliClient } from "#cli/client";
import { syncDevApp } from "#cli/devSession";
import { makeDevStateStore } from "#cli/devState";
import { captureConsole, fakeHttpClient, memoryFileSystem, PathLive } from "./fixtures";

const BASE_URL = "https://api.reintersect.com";

const STATE_FILE = "/project/.reintersect/dev/session.json";

const PROJECT: CliProject = {
  root: "/project",
  entry: "/project/src/app.ts",
  buildDirectory: "/project/.reintersect/build",
  devDirectory: "/project/.reintersect/dev",
};

const MANIFEST = {
  schemaVersion: 1 as const,
  name: "Launchpad",
  slug: "launchpad",
  hosting: "self" as const,
  endpoint: { url: "https://launchpad.example.com/reintersect" },
  scopes: [],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
};

const devApp = (overrides: Record<string, unknown>) => ({
  appId: "app_dev",
  slug: "launchpad-1a2b3c",
  clientId: "rac_dev",
  devInstallId: "install_dev",
  version: {
    id: "version_1",
    appId: "app_dev",
    number: 1,
    status: "preview",
    target: "preview",
    manifestHash: "hash_1",
    bundleSha: null,
    reconsentRequired: false,
    playgroundUrl: null,
    createdAt: "2026-10-05T00:00:00.000Z",
  },
  playgroundUrl: "https://app.reintersect.com/dev/app_dev",
  created: false,
  ...overrides,
});

const cachedState = (appId: string) =>
  `${JSON.stringify({ version: 1, baseUrl: BASE_URL, appId, signingSecret: "whsec_cached" })}\n`;

const runSync = (requests: Array<RecordedRequest>, files: Map<string, string>) =>
  Effect.gen(function* () {
    const connection = { baseUrl: BASE_URL, apiKey: Option.some(Redacted.make("rei_test_key")) };
    const client = yield* makeCliClient(connection);
    const state = yield* makeDevStateStore(PROJECT);

    return yield* syncDevApp({ client, connection, manifest: MANIFEST, state });
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        fakeHttpClient(requests, ({ search }) =>
          search.includes("reveal=signing-secret")
            ? { status: 200, body: devApp({ signingSecret: "whsec_revealed" }) }
            : { status: 200, body: devApp({}) },
        ),
        memoryFileSystem(files),
        PathLive,
      ),
    ),
  );

describe("dev app signing secret", () => {
  it.effect("asks for the secret once and caches it in the project's dev state", () => {
    const requests: Array<RecordedRequest> = [];
    const files = new Map<string, string>();
    const lines: Array<string> = [];

    return Effect.gen(function* () {
      const session = yield* runSync(requests, files).pipe(captureConsole(lines));

      expect(requests.map(({ search }) => search)).toStrictEqual(["?reveal=signing-secret"]);
      expect(Redacted.value(session.signingSecret)).toBe("whsec_revealed");
      expect(JSON.parse(files.get(STATE_FILE) ?? "{}")).toStrictEqual({
        version: 1,
        baseUrl: BASE_URL,
        appId: "app_dev",
        signingSecret: "whsec_revealed",
      });
      expect(lines.join("\n")).not.toContain("whsec_");
    });
  });

  it.effect("reuses the cached secret without asking for it again", () => {
    const requests: Array<RecordedRequest> = [];
    const files = new Map([[STATE_FILE, cachedState("app_dev")]]);

    return Effect.gen(function* () {
      const session = yield* runSync(requests, files);

      expect(requests.map(({ search }) => search)).toStrictEqual([""]);
      expect(Redacted.value(session.signingSecret)).toBe("whsec_cached");
      expect(files.get(STATE_FILE)).toBe(cachedState("app_dev"));
    });
  });

  it.effect("asks again when the cache belongs to another dev app", () => {
    const requests: Array<RecordedRequest> = [];
    const files = new Map([[STATE_FILE, cachedState("app_other")]]);

    return Effect.gen(function* () {
      const session = yield* runSync(requests, files);

      expect(requests.map(({ search }) => search)).toStrictEqual(["", "?reveal=signing-secret"]);
      expect(Redacted.value(session.signingSecret)).toBe("whsec_revealed");
      expect(JSON.parse(files.get(STATE_FILE) ?? "{}")).toMatchObject({ appId: "app_dev" });
    });
  });
});
