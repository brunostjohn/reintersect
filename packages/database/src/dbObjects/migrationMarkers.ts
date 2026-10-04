import type { DbObjectGroup, MigrationMarker } from "./types.ts";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { allObjects, fingerprintObject } from "./fingerprint.ts";

const MARKER_PATTERN = /^-- db-object (\S+) sha256:([0-9a-f]{64})\s*$/gm;

const markersIn = (migration: string, sql: string) =>
  globalThis.Array.from(
    sql.matchAll(MARKER_PATTERN),
    ([, name, fingerprint]): [string, MigrationMarker] => [
      name ?? "",
      { fingerprint: fingerprint ?? "", migration },
    ],
  );

export const readMigrationMarkers = (migrationsDir: string): ReadonlyMap<string, MigrationMarker> =>
  new Map(
    readdirSync(migrationsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
      .flatMap((migration) =>
        readdirSync(join(migrationsDir, migration)).includes("migration.sql")
          ? markersIn(
              migration,
              readFileSync(join(migrationsDir, migration, "migration.sql"), "utf8"),
            )
          : [],
      ),
  );

export const missingOrStaleMarkers = (
  groups: ReadonlyArray<DbObjectGroup>,
  markers: ReadonlyMap<string, MigrationMarker>,
) =>
  allObjects(groups).filter(
    (object) => markers.get(object.name)?.fingerprint !== fingerprintObject(object),
  );
