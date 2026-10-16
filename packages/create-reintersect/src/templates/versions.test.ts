import { FileSystem, Path } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option, Order, pipe, Record, Schema } from "effect";
import { SDK_EFFECT_VERSIONS, SDK_VERSION } from "#buildInfo";
import { TEMPLATE_VERSIONS } from "./versions";

const WORKSPACE_FILE = new URL("../../../../pnpm-workspace.yaml", import.meta.url);

const SDK_MANIFEST = new URL("../../node_modules/@reintersect/sdk/package.json", import.meta.url);

const FIRST_SDK_VERSION_WITH_APPS = [0, 4, 0];

const CATALOG_ENTRY = /^\s+['"]?([^'":]+)['"]?:\s*(\S+)\s*$/u;

const EXACT_VERSION = /^\d+\.\d+\.\d+$/u;

const SdkManifestSchema = Schema.parseJson(
  Schema.Struct({
    version: Schema.String,
    exports: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
  }),
);

interface CatalogSection {
  readonly after: ReadonlyArray<string>;
  readonly indent: string;
}

const catalogOf = (lines: ReadonlyArray<string>, { after, indent }: CatalogSection) =>
  pipe(
    Array.reduce(after, lines, (remaining, header) =>
      Array.drop(
        Array.dropWhile(remaining, (line) => line !== header),
        1,
      ),
    ),
    Array.takeWhile((line) => line.startsWith(indent)),
    Array.filterMap((line) =>
      Option.map(
        Option.fromNullable(CATALOG_ENTRY.exec(line)),
        ([, name = "", version = ""]) => [name, version] as const,
      ),
    ),
    Record.fromEntries,
  );

const workspaceCatalogs = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const lines = (yield* fs.readFileString(yield* path.fromFileUrl(WORKSPACE_FILE))).split("\n");

  return {
    catalog: catalogOf(lines, { after: ["catalog:"], indent: "  " }),
    effect: catalogOf(lines, { after: ["catalogs:", "  effect:"], indent: "    " }),
  };
});

describe("template versions", () => {
  it.effect("pin the effect family to the versions the SDK peers on, as in the catalog", () =>
    Effect.gen(function* () {
      const { effect } = yield* workspaceCatalogs;

      expect(SDK_EFFECT_VERSIONS).toEqual({
        effect: effect.effect,
        "@effect/platform": effect["@effect/platform"],
        "@effect/platform-node": effect["@effect/platform-node"],
        "@effect/vitest": effect["@effect/vitest"],
      });
      expect(TEMPLATE_VERSIONS).toMatchObject(SDK_EFFECT_VERSIONS);
    }).pipe(Effect.provide(NodeContext.layer)),
  );

  it.effect("start every other catalog package at the catalog version", () =>
    Effect.gen(function* () {
      const { catalog } = yield* workspaceCatalogs;

      const drifted = pipe(
        Record.toEntries(TEMPLATE_VERSIONS),
        Array.filterMap(([name, range]) =>
          pipe(
            Record.get(catalog, name),
            Option.filter((version) => EXACT_VERSION.test(version)),
            Option.filter((version) => range !== `^${version}`),
            Option.map((version) => `${name}: template ${range}, catalog ${version}`),
          ),
        ),
      );

      expect(Record.keys(catalog)).toEqual(expect.arrayContaining(["arktype", "vitest", "zod"]));
      expect(drifted).toEqual([]);
    }).pipe(Effect.provide(NodeContext.layer)),
  );

  it.effect("pin an SDK release whose exports include ./app", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const sdk = yield* Schema.decodeUnknown(SdkManifestSchema)(
        yield* fs.readFileString(yield* path.fromFileUrl(SDK_MANIFEST)),
      );
      const pinned = Array.map(SDK_VERSION.split(".").slice(0, 3), (part) =>
        Number.parseInt(part, 10),
      );

      expect(SDK_VERSION.split("-")[0]).toBe(sdk.version);
      expect(Record.has(sdk.exports, "./app")).toBe(true);
      expect(Order.array(Order.number)(pinned, FIRST_SDK_VERSION_WITH_APPS)).toBeGreaterThanOrEqual(
        0,
      );
    }).pipe(Effect.provide(NodeContext.layer)),
  );
});
