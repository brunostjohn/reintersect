import type {
  SnapshotArchiveTable,
  SnapshotAsset,
  SnapshotAssetKey,
  SnapshotColumn,
  SnapshotManifest,
  SnapshotOrganization,
  SnapshotTable,
} from "./manifest";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import postgres from "postgres";
import { bucketClient, missingBucketVariables } from "./buckets";
import { cacheDirectory, countLines, optionValue, redactSecrets, rowId } from "./lines";
import {
  ASSET_SOURCES,
  ENUM_CAST_TOKEN,
  EXCLUDED_TABLES,
  leaksCredentialColumn,
  MIGRATIONS_TABLE,
  NOTIFICATION_TABLE,
  SNAPSHOT_TABLES,
  SNAPSHOT_VERSION,
} from "./manifest";
import { bucketName, headBucket, upload } from "./r2";

interface ExportTableOptions {
  readonly tx: postgres.TransactionSql;
  readonly entry: SnapshotTable;
  readonly organizationId: string;
  readonly directory: string;
  readonly notificationDays?: number;
}

interface BuildArchiveOptions {
  readonly databaseUrl: string;
  readonly slug: string;
  readonly name: string;
  readonly directory: string;
  readonly notificationDays?: number;
}

const CURSOR_ROWS = 2000;
const STATEMENT_TIMEOUT_MS = 10 * 60 * 1000;
const ORGANIZATION_QUERY = "SELECT id, slug, name FROM organization WHERE slug = $1";
const TABLES_QUERY =
  "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'";
const COLUMNS_QUERY =
  "SELECT column_name AS name, udt_name AS type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position";

const outDirectory = optionValue("--out");
const uploads = !process.argv.slice(2).includes("--no-upload");

const archiveDirectory = (name: string) =>
  outDirectory ? resolve(outDirectory) : cacheDirectory(name);

const snapshotName = (slug: string) =>
  `${slug}-${new Date().toISOString().slice(0, 16).replaceAll("-", "").replaceAll(":", "")}Z`;

const notificationWindow = () => {
  const raw = optionValue("--notification-days");
  if (raw === undefined) return undefined;

  const days = Number(raw);
  if (!Number.isInteger(days) || days <= 0) {
    throw new Error("--notification-days takes a positive whole number of days");
  }

  return days;
};

const archiveFiles = (manifest: SnapshotManifest) => [
  "manifest.json",
  ...manifest.tables.map((table) => table.file),
  ...manifest.assets.map((asset) => asset.file),
];

const uploadArchive = async (name: string, directory: string, files: ReadonlyArray<string>) => {
  for (const file of files) {
    await upload({ key: `${name}/${file}`, body: await readFile(join(directory, file)) });
  }
};

const whereFor = (entry: SnapshotTable, notificationDays?: number) =>
  entry.table === NOTIFICATION_TABLE && notificationDays !== undefined
    ? `${entry.where} AND "createdAt" >= now() - make_interval(days := ${notificationDays})`
    : entry.where;

const columnExpression = (entry: SnapshotTable, column: SnapshotColumn) => {
  const override = entry.overrides?.[column.name];
  if (!override) return `"${column.name}"`;

  return `${override.replaceAll(ENUM_CAST_TOKEN, `::"${column.type}"`)} AS "${column.name}"`;
};

const assertCoverage = async (tx: postgres.TransactionSql) => {
  const rows = await tx.unsafe<{ readonly name: string }[]>(TABLES_QUERY);
  const known = new Set([...EXCLUDED_TABLES, ...SNAPSHOT_TABLES.map((entry) => entry.table)]);
  const unknown = rows.map((row) => row.name).filter((name) => !known.has(name));

  if (unknown.length > 0) {
    throw new Error(`Tables outside the snapshot policy: ${unknown.sort().join(", ")}`);
  }
};

const migrationHistory = async (tx: postgres.TransactionSql) => {
  const [presence] = await tx.unsafe<{ readonly present: boolean }[]>(
    `SELECT to_regclass('public.${MIGRATIONS_TABLE}') IS NOT NULL AS present`,
  );
  if (!presence?.present) return [];

  const rows = await tx.unsafe<{ readonly name: string }[]>(
    `SELECT migration_name AS name FROM ${MIGRATIONS_TABLE} ORDER BY started_at DESC`,
  );

  return rows.map((row) => row.name);
};

const exportTable = async ({
  tx,
  entry,
  organizationId,
  directory,
  notificationDays,
}: ExportTableOptions): Promise<SnapshotArchiveTable | null> => {
  const columns = await tx.unsafe<SnapshotColumn[]>(COLUMNS_QUERY, [entry.table]);
  if (columns.length === 0) {
    console.log(`table ${entry.table} is not in the source database, skipped`);
    return null;
  }

  const credentialColumn = columns.find((column) => leaksCredentialColumn(entry, column.name));
  if (credentialColumn) {
    throw new Error(
      `Column ${entry.table}.${credentialColumn.name} reads as a credential and nothing replaces it`,
    );
  }

  const strayOverride = Object.keys(entry.overrides ?? {}).find(
    (name) => !columns.some((column) => column.name === name),
  );
  if (strayOverride) {
    throw new Error(`Override ${entry.table}.${strayOverride} has no matching column`);
  }

  const selection = columns.map((column) => columnExpression(entry, column)).join(", ");
  const query = `SELECT row_to_json(t)::text AS line FROM (SELECT ${selection} FROM "${entry.table}" WHERE ${whereFor(entry, notificationDays)}) t`;
  const file = join("tables", `${entry.table}.jsonl.gz`);

  await mkdir(join(directory, "tables"), { recursive: true });

  const gzip = createGzip();
  const flushed = pipeline(gzip, createWriteStream(join(directory, file)));
  const batches: number[] = [];
  const redactedIds: string[] = [];

  try {
    await tx
      .unsafe<{ readonly line: string }[]>(query, [organizationId])
      .cursor(CURSOR_ROWS, (rows) => {
        batches.push(rows.length);

        const lines = rows.map(({ line }) => {
          const redacted = redactSecrets(line);
          if (redacted !== line) redactedIds.push(rowId(line));
          return `${redacted}\n`;
        });
        gzip.write(lines.join(""));
      });
    gzip.end();
    await flushed;
  } catch (error) {
    gzip.destroy();
    await flushed.catch(() => undefined);
    throw error;
  }

  const rowCount = batches.reduce((total, count) => total + count, 0);
  const written = await countLines(join(directory, file));
  if (written !== rowCount) {
    throw new Error(`${entry.table} wrote ${written} lines for ${rowCount} rows`);
  }

  if (redactedIds.length > 0) {
    console.log(
      `${entry.table}: redacted secret-looking values in ${redactedIds.length} rows: ${redactedIds.join(", ")}`,
    );
  }

  return { name: entry.table, file, rows: rowCount, redactedRows: redactedIds.length, columns };
};

const assetKeys = async (tx: postgres.TransactionSql, organizationId: string) => {
  const keys: SnapshotAssetKey[] = [];

  for (const source of ASSET_SOURCES) {
    const entry = SNAPSHOT_TABLES.find((candidate) => candidate.table === source.table);
    if (!entry) throw new Error(`No snapshot policy for asset table ${source.table}`);

    const sourceFilter = source.where === undefined ? "" : ` AND (${source.where})`;
    const rows = await tx.unsafe<{ readonly key: string }[]>(
      `SELECT DISTINCT "${source.column}" AS key FROM "${source.table}" WHERE (${entry.where}) AND "${source.column}" IS NOT NULL AND "${source.column}" NOT LIKE 'http%'${sourceFilter}`,
      [organizationId],
    );
    keys.push(...rows.map((row) => ({ key: row.key, bucket: source.bucket })));
  }

  return keys;
};

const fetchAssets = async (keys: ReadonlyArray<SnapshotAssetKey>, directory: string) => {
  const buckets = bucketClient();
  if (!buckets)
    throw new Error(`${missingBucketVariables().join(", ")} must be set to copy assets`);

  const assets: SnapshotAsset[] = [];

  for (const { key, bucket } of keys) {
    const object = await buckets.client
      .send(new GetObjectCommand({ Bucket: buckets.names[bucket], Key: key }))
      .catch((error: unknown) => {
        const reason = error instanceof Error ? error.name : "unknown";
        console.log(`asset ${bucket}/${key} is unavailable (${reason})`);

        return null;
      });
    if (object?.Body === undefined) continue;

    const file = join("assets", bucket, key);

    await mkdir(dirname(join(directory, file)), { recursive: true });
    await writeFile(join(directory, file), await object.Body.transformToByteArray());
    assets.push({
      key,
      bucket,
      file,
      contentType: object.ContentType ?? "application/octet-stream",
    });
  }

  console.log(`assets: ${assets.length} of ${keys.length} copied`);

  return assets;
};

const buildArchive = async ({
  databaseUrl,
  slug,
  name,
  directory,
  notificationDays,
}: BuildArchiveOptions) => {
  const missingVariables = missingBucketVariables();
  if (missingVariables.length > 0) {
    throw new Error(`${missingVariables.join(", ")} must be set to copy assets`);
  }

  const sql = postgres(databaseUrl, { max: 1, prepare: false });

  await mkdir(directory, { recursive: true });

  const gathered = await sql
    .begin("isolation level repeatable read read only", async (tx) => {
      await tx.unsafe(`SET LOCAL statement_timeout = '${STATEMENT_TIMEOUT_MS}'`);
      const [organization] = await tx.unsafe<SnapshotOrganization[]>(ORGANIZATION_QUERY, [slug]);
      if (!organization) throw new Error(`No organization has the slug ${slug}`);

      await assertCoverage(tx);

      const migrations = await migrationHistory(tx);
      const tables: SnapshotArchiveTable[] = [];
      const missingTables: string[] = [];

      for (const entry of SNAPSHOT_TABLES) {
        const table = await exportTable({
          tx,
          entry,
          organizationId: organization.id,
          directory,
          notificationDays,
        });
        if (table === null) missingTables.push(entry.table);
        else tables.push(table);
      }

      return {
        organization,
        migrations,
        tables,
        missingTables,
        keys: await assetKeys(tx, organization.id),
      };
    })
    .finally(() => sql.end());

  const manifest: SnapshotManifest = {
    version: SNAPSHOT_VERSION,
    name,
    organization: gathered.organization,
    takenAt: new Date().toISOString(),
    source: {
      migrationHead: gathered.migrations[0] ?? null,
      migrationCount: gathered.migrations.length,
    },
    notificationDays: notificationDays ?? null,
    tables: gathered.tables,
    assets: await fetchAssets(gathered.keys, directory),
    missingTables: gathered.missingTables,
    excludedTables: [...EXCLUDED_TABLES].sort(),
  };

  await writeFile(join(directory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  return manifest;
};

const runExport = async () => {
  const slug = optionValue("--org");
  if (!slug) throw new Error("--org <slug> is required");

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");

  const name = snapshotName(slug);
  const directory = archiveDirectory(name);
  const manifest = await buildArchive({
    databaseUrl,
    slug,
    name,
    directory,
    notificationDays: notificationWindow(),
  }).catch(async (error: unknown) => {
    await rm(directory, { recursive: true, force: true });
    throw error;
  });

  console.table(Object.fromEntries(manifest.tables.map((table) => [table.name, table.rows])));
  console.log(`snapshot ${manifest.name} of ${manifest.organization.name}`);
  console.log(`tables ${manifest.tables.length}, assets ${manifest.assets.length}`);
  console.log(`output ${directory}`);

  if (!uploads) {
    console.log(`upload skipped, send it later with --upload-only ${name}`);
    return;
  }

  await uploadArchive(name, directory, archiveFiles(manifest));
  console.log(`uploaded to ${bucketName()}/${name}`);
};

const runUploadOnly = async (name: string) => {
  const directory = archiveDirectory(name);
  const manifest = JSON.parse(
    await readFile(join(directory, "manifest.json"), "utf8"),
  ) as SnapshotManifest;
  const files = archiveFiles(manifest);

  await headBucket();
  await uploadArchive(name, directory, files);

  console.log(`uploaded ${files.length} files from ${directory} to ${bucketName()}/${name}`);
};

const uploadOnly = optionValue("--upload-only");

if (uploadOnly) {
  await runUploadOnly(uploadOnly);
} else {
  await runExport();
}
