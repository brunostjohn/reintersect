import type { ToolMeta } from "@reintersect/backend/schema";
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { ModelRPCClient } from "$lib/effect/rpc";
import { ToolMetadataLoader } from "$lib/effect/toolMetadataLoader";

const toolMeta = (slug: string, toolkitSlug: string): ToolMeta => ({
  slug,
  toolName: slug,
  toolkitSlug,
  name: toolkitSlug,
});

const KNOWN_TOOLS = [
  toolMeta("GMAIL_SEND_EMAIL", "gmail"),
  toolMeta("GMAIL_FETCH_EMAILS", "gmail"),
  toolMeta("LINEAR_GET_ISSUE", "linear"),
];

const stubClient = () => {
  const batches: string[][] = [];
  const client = {
    GetToolMetas: ({ toolIds }: { toolIds: readonly string[] }) => {
      batches.push([...toolIds]);

      return Effect.succeed(KNOWN_TOOLS.filter(({ slug }) => toolIds.includes(slug)));
    },
  } as unknown as ModelRPCClient;

  return { batches, client };
};

const runLoads = (client: ModelRPCClient, toolIds: readonly string[]) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const loader = yield* ToolMetadataLoader;

      return yield* Effect.all(
        toolIds.map((toolId) => loader.load(toolId)),
        { concurrency: "unbounded" },
      );
    }).pipe(
      Effect.provide(
        ToolMetadataLoader.DefaultWithoutDependencies.pipe(
          Layer.provide(Layer.succeed(ModelRPCClient, client)),
        ),
      ),
      Effect.scoped,
    ),
  );

describe("ToolMetadataLoader", () => {
  it("collapses concurrent loads into one request and answers each by slug", async () => {
    const { batches, client } = stubClient();

    const metas = await runLoads(client, [
      "GMAIL_SEND_EMAIL",
      "LINEAR_GET_ISSUE",
      "GMAIL_FETCH_EMAILS",
    ]);

    expect(batches).toEqual([["GMAIL_SEND_EMAIL", "LINEAR_GET_ISSUE", "GMAIL_FETCH_EMAILS"]]);
    expect(metas.map(({ toolkitSlug }) => toolkitSlug)).toEqual(["gmail", "linear", "gmail"]);
  });

  it("fails only the waiter whose slug is absent from the response", async () => {
    const { client } = stubClient();

    const metas = await runLoads(client, ["GMAIL_SEND_EMAIL", "LINEAR_GET_ISSUE"]);

    expect(metas.map(({ toolkitSlug }) => toolkitSlug)).toEqual(["gmail", "linear"]);

    await expect(runLoads(client, ["GMAIL_SEND_EMAIL", "NOT_A_REAL_TOOL"])).rejects.toThrow(
      "NOT_A_REAL_TOOL",
    );
  });

  it("fails every waiter in a batch when the request fails", async () => {
    const client = {
      GetToolMetas: () => Effect.fail("upstream unavailable" as const),
    } as unknown as ModelRPCClient;

    await expect(runLoads(client, ["GMAIL_SEND_EMAIL", "LINEAR_GET_ISSUE"])).rejects.toThrow(
      "upstream unavailable",
    );
  });
});
