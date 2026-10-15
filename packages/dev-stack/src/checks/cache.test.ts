import { join } from "node:path";
import { FetchHttpClient, FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { cachedShards, packRunners } from "#checks/cache";

it("packs only cached shards and retains every logical shard exactly once", () => {
  expect(packRunners([true, true, true, true, true])).toEqual([[1, 2, 3, 4], [5]]);
  expect(packRunners([false, false])).toEqual([[1], [2]]);
  expect(packRunners([true, false, true, false, true])).toEqual([[2], [4], [1, 3, 5]]);
  for (const length of [1, 3, 8, 12]) {
    const cached = Array.from({ length }, (_, index) => index % 3 !== 0);
    const packs = packRunners(cached);
    expect(packs.flat().sort((a, b) => a - b)).toEqual(
      Array.from({ length }, (_, index) => index + 1),
    );
    expect(packs.every((pack) => pack.length <= 4)).toBe(true);
    expect(
      packs
        .filter((pack) => pack.length > 1)
        .flat()
        .every((index) => cached[index - 1]),
    ).toBe(true);
  }
});

it.scopedLive("keeps separate runners when Turbo cannot be probed", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const cwd = yield* fs.makeTempDirectoryScoped();
    const result = yield* cachedShards({
      cwd,
      shardCount: 2,
      selection: {
        base: "base",
        changed: [],
        related: [],
        full: ["app"],
        reasons: [],
        projects: [
          {
            name: "app",
            path: join(cwd, "app"),
            directory: "app",
            scripts: { "test:ci": "vitest run" },
          },
        ],
      },
    });
    expect(Option.isNone(result)).toBe(true);
  }).pipe(Effect.provide(Layer.mergeAll(BunContext.layer, FetchHttpClient.layer))),
);

it.scopedLive(
  "probes full and related task hashes without treating absent or cold tasks as hits",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const cwd = yield* fs.makeTempDirectoryScoped();
      yield* fs.writeFileString(
        join(cwd, "package.json"),
        JSON.stringify({ name: "cache-fixture", private: true }),
      );
      yield* fs.makeDirectory(join(cwd, "node_modules/.bin"), { recursive: true });
      const executable = join(cwd, "node_modules/.bin/turbo");
      const fixtures = [
        { status: "HIT", missing: false, expected: [true, true] },
        { status: "MISS", missing: false, expected: [false, false] },
        { status: "HIT", missing: true, expected: [false, false] },
      ] as const;
      for (const fixture of fixtures) {
        yield* fs.writeFileString(
          executable,
          `#!/usr/bin/env node
const args = process.argv.slice(2);
const related = args[1] === "test:changed:ci";
if (!args.includes("--dry=json") || !args.includes("--concurrency=1") || !args.some((arg) => arg.startsWith("--shard="))) process.exit(2);
if (related && !args.includes("/repo/source.ts")) process.exit(3);
console.log(JSON.stringify({ tasks: ${fixture.missing} ? [] : [{ task: args[1], package: related ? "related" : "full", hash: "0123456789abcdef", cache: { status: related ? "${fixture.status}" : "HIT" } }] }));
`,
        );
        yield* fs.chmod(executable, 0o755);
        const result = yield* cachedShards({
          cwd,
          shardCount: 2,
          selection: {
            base: "base",
            changed: [],
            related: ["/repo/source.ts"],
            full: ["full"],
            reasons: [],
            projects: ["full", "related"].map((name) => ({
              name,
              path: join(cwd, name),
              directory: name,
              scripts: { "test:ci": "vitest run", "test:changed:ci": "vitest related" },
            })),
          },
        });
        expect(Option.getOrThrow(result)).toEqual(fixture.expected);
      }
    }).pipe(Effect.provide(Layer.mergeAll(BunContext.layer, FetchHttpClient.layer))),
);
