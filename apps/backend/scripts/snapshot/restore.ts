import type { SnapshotManifest } from "./manifest";
import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { createGunzip } from "node:zlib";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import Redis from "ioredis";
import postgres from "postgres";
import { bucketClient, missingBucketVariables } from "./buckets";
import { cacheDirectory, optionValue } from "./lines";
import { SNAPSHOT_VERSION } from "./manifest";
import { download } from "./r2";

interface LocalColumn {
  readonly table: string;
  readonly name: string;
  readonly nullable: string;
  readonly columnDefault: string | null;
}

interface TablePlan {
  readonly name: string;
  readonly file: string;
  readonly rows: number;
  readonly columns: ReadonlyArray<string>;
}

interface LoadTableOptions {
  readonly tx: postgres.TransactionSql;
  readonly directory: string;
  readonly plan: TablePlan;
}

interface LoadArchiveOptions {
  readonly sql: postgres.Sql;
  readonly directory: string;
  readonly manifest: SnapshotManifest;
}

const BATCH_ROWS = 1000;
const GZIP_PROBE_BYTES = 65_535;
const STATEMENT_TIMEOUT_MS = 10 * 60 * 1000;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const SEARCH_REBUILD = "pnpm --filter @reintersect/background-jobs search:rebuild";
const COLUMNS_QUERY = `SELECT table_name AS "table", column_name AS name, is_nullable AS nullable, column_default AS "columnDefault" FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`;
const OWNER_QUERY = `SELECT u.email FROM member m JOIN "user" u ON u.id = m."userId" WHERE m."organizationId" = $1 AND m.role LIKE '%owner%' ORDER BY m."createdAt" LIMIT 1`;

const migrationsDirectory = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../packages/database/prisma/migrations",
);

const requireLocalHost = (name: string, value: string) => {
  const host = new URL(value).hostname.replaceAll("[", "").replaceAll("]", "");
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(`Refusing to restore into a ${name} that points at ${host}`);
  }
};

const localTarget = () => {
  if (process.env.APP_STAGE !== "local-dev") {
    throw new Error(`Restore needs APP_STAGE=local-dev, it is ${process.env.APP_STAGE ?? "unset"}`);
  }

  const databaseUrl = process.env.DATABASE_URL;
  const redisUrl = process.env.REDIS_URL;
  if (!(databaseUrl && redisUrl)) throw new Error("DATABASE_URL and REDIS_URL are required");

  requireLocalHost("DATABASE_URL", databaseUrl);
  requireLocalHost("REDIS_URL", redisUrl);

  return { databaseUrl, redisUrl };
};

const manifestPath = (directory: string) => join(directory, "manifest.json");

const readable = (path: string) =>
  stat(path)
    .then(() => true)
    .catch(() => false);

const resolveArchive = async (snapshot: string) => {
  if (isAbsolute(snapshot)) {
    if (await readable(manifestPath(snapshot))) return snapshot;

    throw new Error(`${snapshot} holds no manifest.json`);
  }

  const directory = cacheDirectory(snapshot);
  if (await readable(manifestPath(directory))) return directory;

  console.log(`fetching ${snapshot} into ${directory}`);
  await download(snapshot, directory);

  return directory;
};

const gzipOpens = (path: string) =>
  new Promise<void>((done, fail) => {
    const stream = createReadStream(path, { end: GZIP_PROBE_BYTES }).pipe(createGunzip());

    stream.on("error", fail);
    stream.on("end", () => done());
    stream.on("data", () => {
      stream.destroy();
      done();
    });
  });

const localMigrationHead = async () => {
  const entries = await readdir(migrationsDirectory, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .at(-1);
};

const verifyArchive = async (directory: string) => {
  const manifest = JSON.parse(await readFile(manifestPath(directory), "utf8")) as SnapshotManifest;
  if (manifest.version !== SNAPSHOT_VERSION) {
    throw new Error(`Archive version ${manifest.version} is not ${SNAPSHOT_VERSION}`);
  }

  for (const { file } of [...manifest.tables, ...manifest.assets]) {
    if (!(await readable(join(directory, file)))) throw new Error(`The archive lacks ${file}`);
  }

  for (const table of manifest.tables) {
    await gzipOpens(join(directory, table.file)).catch(() => {
      throw new Error(`${table.file} is not a readable gzip stream`);
    });
  }

  const head = await localMigrationHead();
  if (!manifest.source.migrationHead) {
    console.log(`warning: the archive records no migration head, local is ${head}`);
  } else if (manifest.source.migrationHead !== head) {
    console.log(`warning: archive migration ${manifest.source.migrationHead}, local ${head}`);
  }

  return manifest;
};

const reconcile = (manifest: SnapshotManifest, local: ReadonlyArray<LocalColumn>) => {
  const schema = new Map<string, LocalColumn[]>();

  for (const column of local) {
    schema.set(column.table, [...(schema.get(column.table) ?? []), column]);
  }

  const plans: TablePlan[] = [];
  const skipped: string[] = [];
  const ignored: string[] = [];
  const unfillable: string[] = [];

  for (const table of manifest.tables) {
    const columns = schema.get(table.name);
    if (!columns) {
      skipped.push(table.name);
      continue;
    }

    const archived = new Set(table.columns.map((column) => column.name));
    const present = new Set(columns.map((column) => column.name));

    ignored.push(
      ...[...archived].filter((name) => !present.has(name)).map((name) => `${table.name}.${name}`),
    );
    unfillable.push(
      ...columns
        .filter(
          (column) =>
            !archived.has(column.name) && column.nullable === "NO" && column.columnDefault === null,
        )
        .map((column) => `${table.name}.${column.name}`),
    );
    plans.push({
      name: table.name,
      file: table.file,
      rows: table.rows,
      columns: columns.filter((column) => archived.has(column.name)).map((column) => column.name),
    });
  }

  if (unfillable.length > 0) {
    throw new Error(`The archive cannot fill required local columns: ${unfillable.join(", ")}`);
  }

  return { plans, skipped, ignored };
};

const assertEmpty = async (sql: postgres.Sql, plans: ReadonlyArray<TablePlan>) => {
  const rows = await sql.unsafe<{ readonly name: string; readonly rows: number }[]>(
    plans
      .map((plan) => `SELECT '${plan.name}' AS name, count(*)::int AS rows FROM "${plan.name}"`)
      .join(" UNION ALL "),
  );
  const filled = rows.filter((row) => row.rows > 0);

  if (filled.length > 0) {
    const named = filled.slice(0, 5).map((row) => `${row.name} (${row.rows})`);
    const rest = filled.length - named.length;

    throw new Error(
      `${named.join(", ")}${rest > 0 ? ` and ${rest} more tables` : ""} already hold rows, start from an empty database with pnpm stack reset --snapshot <name>`,
    );
  }
};

const loadTable = async ({ tx, directory, plan }: LoadTableOptions) => {
  const list = plan.columns.map((name) => `"${name}"`).join(", ");
  const statement = `INSERT INTO "${plan.name}" (${list}) SELECT ${list} FROM json_populate_recordset(NULL::"${plan.name}", $1::text::json)`;
  const lines = createInterface({
    input: createReadStream(join(directory, plan.file)).pipe(createGunzip()),
    crlfDelay: Number.POSITIVE_INFINITY,
  });

  const batch: string[] = [];
  const counts: number[] = [];

  const flush = async () => {
    if (batch.length === 0) return;

    const result = await tx.unsafe(statement, [`[${batch.join(",")}]`]);
    counts.push(result.count);
    batch.length = 0;
  };

  for await (const line of lines) {
    batch.push(line);
    if (batch.length === BATCH_ROWS) await flush();
  }
  await flush();

  return counts.reduce((total, count) => total + count, 0);
};

const loadArchive = async ({ sql, directory, manifest }: LoadArchiveOptions) => {
  const local = await sql.unsafe<LocalColumn[]>(COLUMNS_QUERY);
  const { plans, skipped, ignored } = reconcile(manifest, local);

  console.log(
    `${plans.length} tables to load, ${skipped.length} skipped, ${ignored.length} columns without a local match`,
  );
  for (const name of skipped) console.log(`skipping ${name}, the local schema has no such table`);
  for (const name of ignored) console.log(`ignoring ${name}, the local schema has no such column`);

  await assertEmpty(sql, plans);
  await sql.begin(async (tx) => {
    await tx.unsafe("SET LOCAL session_replication_role = replica");

    for (const plan of plans) {
      const rows = await loadTable({ tx, directory, plan });
      if (rows !== plan.rows) {
        throw new Error(`${plan.name} loaded ${rows} rows, the manifest records ${plan.rows}`);
      }
      console.log(`${plan.name} ${rows}`);
    }
  });

  const [owner] = await sql.unsafe<{ readonly email: string }[]>(OWNER_QUERY, [
    manifest.organization.id,
  ]);

  return { plans, skipped, ignored, owner: owner?.email };
};

const uploadAssets = async (manifest: SnapshotManifest, directory: string) => {
  const buckets = bucketClient();
  if (!buckets) {
    console.log(`warning: ${missingBucketVariables().join(", ")} unset, images stay unavailable`);

    return 0;
  }

  for (const asset of manifest.assets) {
    await buckets.client.send(
      new PutObjectCommand({
        Bucket: buckets.names[asset.bucket],
        Key: asset.key,
        Body: await readFile(join(directory, asset.file)),
        ContentType: asset.contentType,
      }),
    );
  }

  return manifest.assets.length;
};

const runRestore = async () => {
  const { databaseUrl, redisUrl } = localTarget();
  const snapshot = optionValue("--snapshot");
  if (!snapshot) throw new Error("--snapshot <name|directory> is required");

  const directory = await resolveArchive(snapshot);
  const manifest = await verifyArchive(directory);
  if (process.argv.slice(2).includes("--assets-only")) {
    console.log(`assets uploaded: ${await uploadAssets(manifest, directory)}`);

    return;
  }

  const sql = postgres(databaseUrl, {
    max: 1,
    connection: { statement_timeout: STATEMENT_TIMEOUT_MS },
  });
  const loaded = await loadArchive({ sql, directory, manifest }).finally(() => sql.end());

  const redis = new Redis(redisUrl);
  await redis.flushall();
  await redis.quit();

  const assets = await uploadAssets(manifest, directory);

  console.table(Object.fromEntries(loaded.plans.map((plan) => [plan.name, plan.rows])));
  console.log(`restored ${manifest.name} from ${directory}`);
  console.log(`skipped tables: ${loaded.skipped.join(", ") || "none"}`);
  console.log(`not in the source, left empty: ${manifest.missingTables.join(", ") || "none"}`);
  console.log(`columns without a local match: ${loaded.ignored.join(", ") || "none"}`);
  console.log(`assets uploaded: ${assets}`);
  console.log(
    `organization ${manifest.organization.slug}, sign in as ${loaded.owner ?? "any member"}`,
  );
  console.log(`rebuild Meilisearch with ${SEARCH_REBUILD}`);
};

await runRestore();
