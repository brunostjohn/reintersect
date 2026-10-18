import type { HarnessToolSpecsPayload } from "@reintersect/database";
import type { ToolSet } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { jsonSchema, tool } from "ai";
import { Effect, Layer, Option, Predicate, Stream } from "effect";
import { clientTools } from "#ai/clientTools/index";
import { HarnessSessions } from "#services/harnessSessions";
import { harnessToolSpecs, recordHarnessToolset } from "./harnessToolSpecs";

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

const storedLikeJsonb = (specs: HarnessToolSpecsPayload): HarnessToolSpecsPayload =>
  JSON.parse(JSON.stringify([...specs].reverse()), (_key, value: unknown) =>
    Predicate.isRecord(value) ? Object.fromEntries(Object.entries(value).reverse()) : value,
  );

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

interface RecordedSpecs {
  readonly conversationId: string;
  readonly toolSpecs: HarnessToolSpecsPayload;
}

const recordToolset = (stored: Option.Option<HarnessToolSpecsPayload>, tools: ToolSet) =>
  Effect.gen(function* () {
    const recorded: Array<RecordedSpecs> = [];
    const sessions = Layer.succeed(HarnessSessions, {
      recordToolSpecs: (options: RecordedSpecs) => Effect.sync(() => recorded.push(options)),
    } as unknown as HarnessSessions);

    const specs = yield* recordHarnessToolset({ conversationId: "chat-1", stored, tools }).pipe(
      Effect.provide(sessions),
    );

    return { specs, recorded };
  });

describe("recordHarnessToolset", () => {
  it.effect("returns the specs a new session stores without writing anything", () =>
    Effect.gen(function* () {
      const { specs, recorded } = yield* recordToolset(Option.none(), current);

      expect(specs).toStrictEqual(yield* harnessToolSpecs(current));
      expect(recorded).toStrictEqual([]);
    }),
  );

  it.effect("leaves the row alone when storage only reordered the same specs", () =>
    Effect.gen(function* () {
      const first = yield* harnessToolSpecs(current);
      const { recorded } = yield* recordToolset(Option.some(storedLikeJsonb(first)), reordered);

      expect(recorded).toStrictEqual([]);
    }),
  );

  it.effect("records today's specs when a tool appeared after the first turn", () =>
    Effect.gen(function* () {
      const started = yield* harnessToolSpecs({ lookup });
      const { specs, recorded } = yield* recordToolset(Option.some(started), current);

      expect(specs.map(({ name }) => name)).toStrictEqual([
        "createConnection",
        "lookup",
        "multiChoice",
        "progress",
      ]);
      expect(recorded).toStrictEqual([{ conversationId: "chat-1", toolSpecs: specs }]);
    }),
  );
});
