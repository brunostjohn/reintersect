import type { HarnessToolSpecsPayload } from "@reintersect/database";
import type { ToolSet } from "ai";
import { executeTool, isExecutableTool } from "@ai-sdk/provider-utils";
import { describe, expect, it } from "@effect/vitest";
import { asSchema, jsonSchema, tool } from "ai";
import { Effect, Option, Predicate, Record, Stream } from "effect";
import { clientTools } from "#ai/clientTools/index";
import {
  freezeHarnessToolset,
  HARNESS_TOOL_UNAVAILABLE_MESSAGE,
  harnessToolSpecs,
} from "./harnessToolSpecs";

type HarnessTool = ToolSet[string];

const lookup = tool({
  description: "Look something up today.",
  inputSchema: jsonSchema<{ query: string }>(
    {
      type: "object",
      required: ["query"],
      properties: { query: { type: "string", description: "What to look up." } },
    },
    {
      validate: (value) =>
        Predicate.hasProperty(value, "query") && Predicate.isString(value.query)
          ? { success: true, value: { query: value.query } }
          : { success: false, error: new Error("query is required") },
    },
  ),
  execute: ({ query }) => `found ${query}`,
});

const progress = tool({
  description: "Stream progress.",
  inputSchema: jsonSchema({ type: "object", properties: {} }),
  execute: () => Stream.toAsyncIterable(Stream.make("working", "done")),
});

const current: ToolSet = { progress, lookup, ...clientTools };

const reordered: ToolSet = {
  multiChoice: clientTools.multiChoice,
  lookup: {
    ...lookup,
    inputSchema: jsonSchema({
      properties: { query: { description: "What to look up.", type: "string" } },
      required: ["query"],
      type: "object",
    }),
  },
  createConnection: clientTools.createConnection,
  progress,
};

const frozenSpecs: HarnessToolSpecsPayload = [
  {
    name: "retired",
    description: "A tool this conversation started with.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "lookup",
    description: "Look something up, as first advertised.",
    inputSchema: {
      type: "object",
      properties: { term: { type: "string" } },
      required: ["term"],
    },
  },
];

const storedLikeJsonb = (specs: HarnessToolSpecsPayload): HarnessToolSpecsPayload =>
  JSON.parse(JSON.stringify([...specs].reverse()), (_key, value: unknown) =>
    Predicate.isRecord(value) ? Object.fromEntries(Object.entries(value).reverse()) : value,
  );

const advertised = (tools: ToolSet) =>
  Effect.forEach(Record.toEntries(tools), ([name, candidate]) =>
    Effect.promise(async () => ({
      name,
      description: candidate.description,
      inputSchema: await asSchema(candidate.inputSchema).jsonSchema,
    })),
  );

const runTool = (candidate: HarnessTool | undefined, input: unknown) =>
  Effect.promise(async () => {
    const parts: Array<unknown> = [];

    if (!isExecutableTool(candidate)) return Option.none<Array<unknown>>();

    for await (const part of executeTool<HarnessTool>({
      tool: candidate,
      input: input as never,
      options: { toolCallId: "call-1", messages: [], context: {} } as never,
    })) {
      parts.push(part);
    }

    return Option.some(parts);
  });

describe("harnessToolSpecs", () => {
  it.effect("sorts specs by name and canonicalises schema key order", () =>
    Effect.gen(function* () {
      const first = yield* harnessToolSpecs(current);
      const second = yield* harnessToolSpecs(reordered);

      expect(first.map(({ name }) => name)).toStrictEqual([
        "createConnection",
        "lookup",
        "multiChoice",
        "progress",
      ]);
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      expect(Object.keys(first[1]?.inputSchema ?? {})).toStrictEqual([
        "properties",
        "required",
        "type",
      ]);
    }),
  );
});

describe("freezeHarnessToolset", () => {
  it.effect("returns today's tools and the specs to store when nothing is frozen", () =>
    Effect.gen(function* () {
      const { specs, tools } = yield* freezeHarnessToolset({ frozen: Option.none(), current });

      expect(specs).toStrictEqual(yield* harnessToolSpecs(current));
      expect(Object.keys(tools)).toStrictEqual(specs.map(({ name }) => name));
      expect(tools.lookup?.execute).toBe(lookup.execute);
    }),
  );

  it.effect("advertises the same tools on a later turn after storage reorders the specs", () =>
    Effect.gen(function* () {
      const first = yield* freezeHarnessToolset({ frozen: Option.none(), current });
      const later = yield* freezeHarnessToolset({
        frozen: Option.some(storedLikeJsonb(first.specs)),
        current: reordered,
      });

      expect(JSON.stringify(yield* advertised(later.tools))).toBe(
        JSON.stringify(yield* advertised(first.tools)),
      );
    }),
  );

  it.effect("advertises the frozen description and schema but runs today's handler", () =>
    Effect.gen(function* () {
      const { specs, tools } = yield* freezeHarnessToolset({
        frozen: Option.some(frozenSpecs),
        current,
      });
      const schema = asSchema(tools.lookup?.inputSchema);

      expect(specs.map(({ name }) => name)).toStrictEqual(["lookup", "retired"]);
      expect(Object.keys(tools)).toStrictEqual(["lookup", "retired"]);
      expect(tools.lookup?.description).toBe("Look something up, as first advertised.");
      expect(yield* Effect.promise(async () => await schema.jsonSchema)).toStrictEqual({
        properties: { term: { type: "string" } },
        required: ["term"],
        type: "object",
      });
      expect(
        yield* Effect.promise(async () => await schema.validate?.({ query: "roadmap" })),
      ).toStrictEqual({ success: true, value: { query: "roadmap" } });
      expect(yield* runTool(tools.lookup, { query: "roadmap" })).toStrictEqual(
        Option.some([{ type: "final", output: "found roadmap" }]),
      );
    }),
  );

  it.effect("answers a frozen tool with no handler today instead of throwing", () =>
    Effect.gen(function* () {
      const { tools } = yield* freezeHarnessToolset({ frozen: Option.some(frozenSpecs), current });

      expect(tools.retired?.description).toBe("A tool this conversation started with.");
      expect(yield* runTool(tools.retired, {})).toStrictEqual(
        Option.some([{ type: "final", output: HARNESS_TOOL_UNAVAILABLE_MESSAGE }]),
      );
    }),
  );

  it.effect("keeps client tools without an execute so the turn waits for the person", () =>
    Effect.gen(function* () {
      const first = yield* freezeHarnessToolset({ frozen: Option.none(), current });
      const later = yield* freezeHarnessToolset({ frozen: Option.some(first.specs), current });

      for (const { tools } of [first, later]) {
        expect(yield* runTool(tools.multiChoice, {})).toStrictEqual(Option.none());
        expect(yield* runTool(tools.createConnection, {})).toStrictEqual(Option.none());
        expect(tools.multiChoice?.outputSchema).toBe(clientTools.multiChoice.outputSchema);
      }
    }),
  );

  it.effect("keeps a streaming handler streaming its preliminary results", () =>
    Effect.gen(function* () {
      const first = yield* freezeHarnessToolset({ frozen: Option.none(), current });
      const later = yield* freezeHarnessToolset({ frozen: Option.some(first.specs), current });

      expect(yield* runTool(later.tools.progress, {})).toStrictEqual(
        Option.some([
          { type: "preliminary", output: "working" },
          { type: "preliminary", output: "done" },
          { type: "final", output: "done" },
        ]),
      );
    }),
  );
});
