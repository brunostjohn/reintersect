import type { ZipFixtureEntry } from "#testing/index";
import { FileSystem } from "@effect/platform";
import { NodeFileSystem } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { writeZip } from "#testing/index";
import { ZipEntryReadError, ZipEntryTooLargeError, ZipOpenError } from "./errors.ts";
import { openZipArchive } from "./zip.ts";

const ENTRIES: ReadonlyArray<ZipFixtureEntry> = [
  { name: "channels.json", content: JSON.stringify([{ id: "C1", name: "general" }]) },
  { name: "users.json", content: JSON.stringify([{ id: "U1", name: "ada" }]) },
  { name: "general/2026-09-01.json", content: JSON.stringify([{ ts: "1.0", text: "hi" }]) },
  { name: "integration_logs.json", content: "[]" },
];

const openExport = (zip64?: boolean) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const directory = yield* fs.makeTempDirectoryScoped();
    const path = `${directory}/export.zip`;

    yield* writeZip({ path, entries: ENTRIES, zip64 });

    return yield* openZipArchive(path);
  });

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("openZipArchive", () => {
  it.scoped("lists entries and reads one", () =>
    Effect.gen(function* () {
      const archive = yield* openExport();

      expect(archive.entries.map((entry) => entry.name)).toEqual([
        "channels.json",
        "users.json",
        "general/2026-09-01.json",
        "integration_logs.json",
      ]);

      const bytes = yield* archive.readEntry("users.json", { maxBytes: 1024 });

      expect(JSON.parse(decode(bytes))).toEqual([{ id: "U1", name: "ada" }]);
    }).pipe(Effect.provide(NodeFileSystem.layer)),
  );

  it.scoped("reads a zip64 archive", () =>
    Effect.gen(function* () {
      const archive = yield* openExport(true);

      const bytes = yield* archive.readEntry("general/2026-09-01.json", { maxBytes: 1024 });

      expect(JSON.parse(decode(bytes))).toEqual([{ ts: "1.0", text: "hi" }]);
    }).pipe(Effect.provide(NodeFileSystem.layer)),
  );

  it.scoped("fails when an entry is larger than the limit", () =>
    Effect.gen(function* () {
      const archive = yield* openExport();

      const exit = yield* Effect.exit(archive.readEntry("users.json", { maxBytes: 4 }));

      expect(exit).toStrictEqual(
        Exit.fail(
          new ZipEntryTooLargeError({ entryName: "users.json", maxBytes: 4, sizeBytes: 26 }),
        ),
      );
    }).pipe(Effect.provide(NodeFileSystem.layer)),
  );

  it.scoped("fails when an entry is missing", () =>
    Effect.gen(function* () {
      const archive = yield* openExport();

      const exit = yield* Effect.exit(archive.readEntry("groups.json", { maxBytes: 1024 }));

      expect(exit).toStrictEqual(
        Exit.fail(new ZipEntryReadError({ entryName: "groups.json", message: "Entry not found" })),
      );
    }).pipe(Effect.provide(NodeFileSystem.layer)),
  );

  it.scoped("fails to open a file that is not a zip", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      const directory = yield* fs.makeTempDirectoryScoped();
      const path = `${directory}/export.zip`;

      yield* fs.writeFileString(path, "not a zip");

      const error = yield* Effect.flip(openZipArchive(path));

      expect(error).toBeInstanceOf(ZipOpenError);
    }).pipe(Effect.provide(NodeFileSystem.layer)),
  );
});
