import type { McpSnapshotTool } from "#services/mcp/client/schemas";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { syncMcpConnectorTools } from "./catalogMcp";
import { makeConnectorToolsIndex } from "./catalogTesting";

const tool = (name: string): McpSnapshotTool => ({
  name,
  description: `Runs ${name}.`,
  inputSchema: { type: "object", properties: {} },
  annotations: { readOnlyHint: true },
  consented: { readOnly: true, destructive: false },
  approval: "default",
});

interface ConnectorRow {
  readonly status: "Active" | "AwaitingReconsent" | "Disabled";
  readonly tools: ReadonlyArray<McpSnapshotTool>;
}

const rowOf = ({ status, tools }: ConnectorRow) => ({
  id: "connector1",
  organizationId: "org1",
  appId: null,
  slug: "tracker",
  name: "Tracker",
  url: "https://tracker.example/mcp",
  era: "Modern",
  discoverResult: null,
  status,
  registrationMode: "Cimd",
  allowlist: Array.map(tools, ({ name }) => name),
  toolSnapshot: tools,
  toolSnapshotAt: new Date(0),
  updatedAt: new Date(0),
});

const fakePrisma = (row: Ref.Ref<Option.Option<ConnectorRow>>) =>
  Layer.succeed(PrismaService, {
    mcpConnector: {
      findUnique: () =>
        Effect.map(Ref.get(row), (current) => Option.getOrNull(Option.map(current, rowOf))),
    },
  } as unknown as PrismaService);

const slugsOf = (documents: ReadonlyArray<{ readonly slug: string }>) =>
  Array.map(documents, ({ slug }) => slug);

describe("syncMcpConnectorTools", () => {
  it.effect("deletes the documents of a tool the server removed", () =>
    Effect.gen(function* () {
      const index = yield* makeConnectorToolsIndex([]);
      const row = yield* Ref.make(
        Option.some<ConnectorRow>({
          status: "Active",
          tools: [tool("list_items"), tool("archive_item")],
        }),
      );
      const sync = syncMcpConnectorTools("connector1").pipe(
        Effect.provide(Layer.merge(index.layer, fakePrisma(row))),
      );

      yield* sync;
      const before = slugsOf(yield* index.documents);
      yield* Ref.set(
        row,
        Option.some<ConnectorRow>({ status: "Active", tools: [tool("list_items")] }),
      );
      const result = yield* sync;

      expect(before).toEqual(["mcp_tracker__list_items", "mcp_tracker__archive_item"]);
      expect(slugsOf(yield* index.documents)).toEqual(["mcp_tracker__list_items"]);
      expect(result.deleted).toBe(1);
    }),
  );

  it.effect("removes every document of a disabled or deleted connector", () =>
    Effect.gen(function* () {
      const index = yield* makeConnectorToolsIndex([]);
      const row = yield* Ref.make(
        Option.some<ConnectorRow>({ status: "Active", tools: [tool("list_items")] }),
      );
      const sync = syncMcpConnectorTools("connector1").pipe(
        Effect.provide(Layer.merge(index.layer, fakePrisma(row))),
      );

      yield* sync;
      yield* Ref.set(
        row,
        Option.some<ConnectorRow>({ status: "Disabled", tools: [tool("list_items")] }),
      );
      const disabled = yield* sync;
      const afterDisable = slugsOf(yield* index.documents);
      yield* Ref.set(
        row,
        Option.some<ConnectorRow>({ status: "Active", tools: [tool("list_items")] }),
      );
      yield* sync;
      yield* Ref.set(row, Option.none());
      yield* sync;

      expect(disabled.active).toBe(false);
      expect(afterDisable).toEqual([]);
      expect(slugsOf(yield* index.documents)).toEqual([]);
    }),
  );
});
