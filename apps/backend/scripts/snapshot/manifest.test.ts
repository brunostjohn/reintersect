import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXCLUDED_TABLES, leaksCredentialColumn, SNAPSHOT_TABLES } from "./manifest";

interface PrismaModel {
  readonly name: string;
  readonly body: string;
}

const MODEL_PATTERN = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
const FIELD_PATTERN = /^\s{2,}(\w+)\s+(\w+)/gm;
const MAP_PATTERN = /@@map\("([^"]+)"\)/;
const WRITE_PATTERN = /\b(insert|update|delete|truncate|drop|alter|create)\b/i;
const MUTATION_PATTERN = /\b(update|delete|truncate|drop|alter)\b/i;

const snapshotDirectory = dirname(fileURLToPath(import.meta.url));
const prismaDirectory = join(snapshotDirectory, "../../../../packages/database/prisma");

const readModels = async () => {
  const entries = (await readdir(prismaDirectory)).filter((entry) => entry.endsWith(".prisma"));
  const sources = await Promise.all(
    entries.map((entry) => readFile(join(prismaDirectory, entry), "utf8")),
  );

  return [...sources.join("\n").matchAll(MODEL_PATTERN)].map(([, name, body]) => ({ name, body }));
};

const models: ReadonlyArray<PrismaModel> = await readModels();
const modelNames = new Set(models.map((model) => model.name));

const tableName = (model: PrismaModel) => model.body.match(MAP_PATTERN)?.[1] ?? model.name;

const columnNames = (model: PrismaModel) =>
  [...model.body.matchAll(FIELD_PATTERN)]
    .filter(([, , type]) => !modelNames.has(type))
    .map(([, name]) => name);

const tables = models.map(tableName);
const exported = new Set(SNAPSHOT_TABLES.map((entry) => entry.table));

describe("snapshot manifest", () => {
  it("parses every model in the Prisma schema", () => {
    expect(models.length).toBeGreaterThan(90);
  });

  it("places every table in exactly one set", () => {
    expect(tables.filter((table) => !(exported.has(table) || EXCLUDED_TABLES.has(table)))).toEqual(
      [],
    );
    expect(tables.filter((table) => exported.has(table) && EXCLUDED_TABLES.has(table))).toEqual([]);
  });

  it("lists every exported table once", () => {
    expect(
      SNAPSHOT_TABLES.map((entry) => entry.table).filter(
        (table, index, all) => all.indexOf(table) !== index,
      ),
    ).toEqual([]);
  });

  it("names only tables the schema declares", () => {
    expect([...exported].filter((table) => !tables.includes(table))).toEqual([]);
    expect(
      [...EXCLUDED_TABLES].filter((table) => !(table.startsWith("_") || tables.includes(table))),
    ).toEqual([]);
  });

  it("overrides only columns the schema declares", () => {
    const columns = new Map(models.map((model) => [tableName(model), columnNames(model)]));
    const stray = SNAPSHOT_TABLES.flatMap((entry) =>
      Object.keys(entry.overrides ?? {})
        .filter((column) => !(columns.get(entry.table) ?? []).includes(column))
        .map((column) => `${entry.table}.${column}`),
    );

    expect(stray).toEqual([]);
  });

  it("replaces every credential-named column of an exported table", () => {
    const columns = new Map(models.map((model) => [tableName(model), columnNames(model)]));
    const unscrubbed = SNAPSHOT_TABLES.flatMap((entry) =>
      (columns.get(entry.table) ?? [])
        .filter((column) => leaksCredentialColumn(entry, column))
        .map((column) => `${entry.table}.${column}`),
    );

    expect(unscrubbed).toEqual([]);
  });

  it("does not count an override that repeats the column as a replacement", () => {
    const entry = { table: "Call", where: "true", overrides: { shareToken: ` "shareToken" ` } };

    expect(leaksCredentialColumn(entry, "shareToken")).toBe(true);
    expect(leaksCredentialColumn({ ...entry, overrides: { shareToken: "" } }, "shareToken")).toBe(
      true,
    );
    expect(
      leaksCredentialColumn({ ...entry, overrides: { shareToken: "NULL" } }, "shareToken"),
    ).toBe(false);
  });

  it("writes a connector record before the provenance row that points at it", () => {
    const order = SNAPSHOT_TABLES.map((entry) => entry.table);

    expect(order.indexOf("ConnectorResource")).toBeLessThan(order.indexOf("AgentMemoryProvenance"));
    expect(order.indexOf("ConnectorResource")).toBeLessThan(order.indexOf("PostResource"));
  });

  it("writes connect peers before the external actors and replicas that point at them", () => {
    const order = SNAPSHOT_TABLES.map((entry) => entry.table);

    expect(order.indexOf("TeamConnection")).toBeLessThan(order.indexOf("TeamConnectionPeer"));
    expect(order.indexOf("TeamConnectionPeer")).toBeLessThan(order.indexOf("Actor"));
    expect(order.indexOf("ConnectObject")).toBeLessThan(order.indexOf("ConnectReplica"));
    expect(order.indexOf("TeamMessageBoardPostComment")).toBeLessThan(
      order.indexOf("ConnectReplica"),
    );
    expect(order.indexOf("Actor")).toBeLessThan(order.indexOf("ConnectCallMirror"));
    expect(order.indexOf("TeamMessageBoardPost")).toBeLessThan(order.indexOf("ConnectCallMirror"));
    expect(order.indexOf("ConnectCallMirror")).toBeLessThan(order.indexOf("ConnectReplica"));
    expect(order.indexOf("ConnectCallMirror")).toBeLessThan(
      order.indexOf("TeamMessageBoardPostEvent"),
    );
  });

  it("writes messages, calls and circles before the promises and follow-ups that point at them", () => {
    const order = SNAPSHOT_TABLES.map((entry) => entry.table);

    expect(order.indexOf("MemberChatMessage")).toBeLessThan(order.indexOf("MemberPromise"));
    expect(order.indexOf("TeamMessageBoardPostComment")).toBeLessThan(
      order.indexOf("MemberPromise"),
    );
    expect(order.indexOf("Call")).toBeLessThan(order.indexOf("MemberPromise"));
    expect(order.indexOf("Team")).toBeLessThan(order.indexOf("MemberPromise"));
    expect(order.indexOf("MemberPromise")).toBeLessThan(order.indexOf("MemberPromiseCounterpart"));
    expect(order.indexOf("MemberChatMessage")).toBeLessThan(order.indexOf("FollowUp"));
    expect(order.indexOf("TeamMessageBoardPostComment")).toBeLessThan(order.indexOf("FollowUp"));
    expect(order.indexOf("Team")).toBeLessThan(order.indexOf("DmMoveRequest"));
    expect(order.indexOf("member")).toBeLessThan(order.indexOf("DmPairState"));
  });

  it("exports the installs behind app-authored actors, suspended and pointed at this workspace", () => {
    const order = SNAPSHOT_TABLES.map((entry) => entry.table);
    const entryFor = (table: string) => SNAPSHOT_TABLES.find((entry) => entry.table === table);

    expect(order.indexOf("App")).toBeLessThan(order.indexOf("AppVersion"));
    expect(order.indexOf("AppVersion")).toBeLessThan(order.indexOf("AppInstall"));
    expect(order.indexOf("AppInstall")).toBeLessThan(order.indexOf("Actor"));
    expect(entryFor("Actor")?.where).toContain('"appInstallId" IN');
    expect(entryFor("App")?.overrides).toMatchObject({
      organizationId: "$1::text",
      endpointUrl: "NULL",
    });
    expect(entryFor("AppInstall")?.overrides?.status).toContain("'Suspended'");
    expect([...EXCLUDED_TABLES]).toEqual(
      expect.arrayContaining(["AppSecret", "AppInstallConfig", "AppAuthorizationCode"]),
    );
  });

  it("keeps the export free of write statements", async () => {
    const source = await readFile(join(snapshotDirectory, "export.ts"), "utf8");

    expect(source).not.toMatch(WRITE_PATTERN);
  });

  it("keeps the restore to inserts and selects", async () => {
    const source = await readFile(join(snapshotDirectory, "restore.ts"), "utf8");

    expect(source).not.toMatch(MUTATION_PATTERN);
    expect(source).toMatch(/INSERT INTO/);
  });
});
