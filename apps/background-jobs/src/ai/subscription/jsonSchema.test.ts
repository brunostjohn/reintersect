import { Tool } from "@effect/ai";
import { describe, expect, it } from "@effect/vitest";
import {
  CLARIFICATION_QUESTION_MAX_LENGTH,
  MAX_CLARIFICATIONS_PER_RUN,
  MAX_MEMORIES_PER_RUN,
  MemoryExtractionWireSchema,
} from "@reintersect/agent-memory/extraction";
import { MEMORY_TEXT_MAX_CHARS } from "@reintersect/agent-memory/schema";
import { Predicate } from "effect";
import { subscriptionObjectSchema } from "./jsonSchema";

const ANTHROPIC_GRAMMAR_CHAR_CEILING = 4500;

const MEMORY = {
  text: "Bruno keeps pull requests under 750 lines of source and splits them otherwise.",
  kind: "preference",
  scope: { kind: "member", memberHandle: "m1" },
  aboutMember: "m1",
  validUntil: null,
  dueOn: null,
  tag: null,
  operation: "add",
  supersedes: null,
  sources: [{ messageHandle: "s1", quote: null }],
  salience: "detail",
  entities: [],
  relations: [],
};

const extractionSchema = subscriptionObjectSchema(MemoryExtractionWireSchema);

const nodes = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!Predicate.isRecord(value)) return [];

  return [value, ...Object.values(value).flatMap(nodes)];
};

const isUnknownArray = (value: unknown): value is ReadonlyArray<unknown> => Array.isArray(value);

const at = (value: unknown, path: ReadonlyArray<string>) =>
  path.reduce<unknown>((node, key) => (Predicate.isRecord(node) ? node[key] : undefined), value);

const unionBranches = (emitted: unknown) =>
  nodes(emitted).flatMap((node) =>
    Predicate.isRecord(node) ? [node.anyOf, node.oneOf].filter(isUnknownArray) : [],
  );

const isNullablePair = (branch: ReadonlyArray<unknown>) =>
  branch.length === 2 && Predicate.isRecord(branch[1]) && branch[1].type === "null";

const providerSchemas = async () => [
  {
    route: "openrouter",
    emitted: Tool.getJsonSchemaFromSchemaAst(MemoryExtractionWireSchema.ast) as unknown,
  },
  { route: "subscription", emitted: (await extractionSchema.jsonSchema) as unknown },
];

const memoriesPath = ["properties", "memories", "items"];

const clarificationsPath = ["properties", "clarifications", "items"];

describe("subscriptionObjectSchema", () => {
  it("inlines the wire schema without references", async () => {
    const emitted = await extractionSchema.jsonSchema;

    expect(emitted.type).toBe("object");
    expect(JSON.stringify(emitted)).not.toContain("$ref");
    expect(JSON.stringify(emitted)).not.toContain("$defs");
    expect(emitted.properties?.memories).toMatchObject({
      type: "array",
      maxItems: MAX_MEMORIES_PER_RUN,
    });
  });

  it("closes every object against extra properties", async () => {
    const emitted = await extractionSchema.jsonSchema;
    const objects = nodes(emitted).filter(
      (node): node is Record<string, unknown> => Predicate.isRecord(node) && node.type === "object",
    );

    expect(objects.length).toBeGreaterThan(1);

    for (const node of objects) {
      expect(node.additionalProperties).toBe(false);
    }
  });

  it("decodes a wire the model could return", async () => {
    const result = await extractionSchema.validate?.({ memories: [MEMORY], clarifications: [] });

    if (result?.success !== true) {
      return expect.unreachable("the fixture wire should decode");
    }

    expect(result.value.memories).toHaveLength(1);
    expect(result.value.memories[0]?.text).toBe(MEMORY.text);
  });

  it("accepts more memories than a run records, so the ceiling never strands a run", async () => {
    const memories = Array.from({ length: MAX_MEMORIES_PER_RUN + 1 }, () => MEMORY);

    const result = await extractionSchema.validate?.({ memories, clarifications: [] });

    expect(result?.success).toBe(true);
  });

  it("rejects a memory the wire rules forbid", async () => {
    const result = await extractionSchema.validate?.({
      memories: [{ ...MEMORY, sources: [] }],
      clarifications: [],
    });

    expect(result?.success).toBe(false);
  });

  it("accepts a supersede whose target the resolver has to repair", async () => {
    const result = await extractionSchema.validate?.({
      memories: [{ ...MEMORY, operation: "supersede", supersedes: null }],
      clarifications: [],
    });

    expect(result?.success).toBe(true);
  });
});

describe("the memory extraction schema every provider compiles", () => {
  it("gives every memory one flat object shape", async () => {
    for (const { route, emitted } of await providerSchemas()) {
      expect(at(emitted, [...memoriesPath, "type"]), route).toBe("object");
      expect(
        at(emitted, [...memoriesPath, "properties", "operation", "enum"]),
        route,
      ).toStrictEqual(["add", "supersede"]);
    }
  });

  it("keeps every union to a nullable pair beside the four scope shapes", async () => {
    for (const { route, emitted } of await providerSchemas()) {
      const scope = at(emitted, [...memoriesPath, "properties", "scope", "anyOf"]);

      expect(scope, route).toHaveLength(4);
      expect(
        unionBranches(emitted).filter((branch) => !isNullablePair(branch)),
        route,
      ).toStrictEqual([scope]);
    }
  });

  it("carries the clarification list beside the memories", async () => {
    for (const { route, emitted } of await providerSchemas()) {
      expect(
        at(emitted, [...clarificationsPath, "properties", "kind", "enum"]),
        route,
      ).toStrictEqual(["role_handover"]);
      expect(
        at(emitted, [...clarificationsPath, "properties", "question", "maxLength"]),
        route,
      ).toBe(CLARIFICATION_QUESTION_MAX_LENGTH);
      expect(at(emitted, ["properties", "clarifications", "maxItems"]), route).toBe(
        MAX_CLARIFICATIONS_PER_RUN,
      );
    }
  });

  it("emits every bound without the generated filter prose", async () => {
    for (const { route, emitted } of await providerSchemas()) {
      const json = JSON.stringify(emitted);

      expect(json, route).not.toContain("nonEmptyString");
      expect(json, route).not.toContain("character(s) long");
      expect(at(emitted, [...memoriesPath, "properties", "text", "maxLength"]), route).toBe(
        MEMORY_TEXT_MAX_CHARS,
      );
      expect(at(emitted, [...memoriesPath, "properties", "text", "minLength"]), route).toBe(1);
      expect(at(emitted, [...memoriesPath, "properties", "dueOn", "description"]), route).toBe(
        "YYYY-MM-DD due date of a commitment or work_state, else null",
      );
    }
  });

  it("stays small enough for Anthropic to compile the grammar", async () => {
    for (const { route, emitted } of await providerSchemas()) {
      expect(JSON.stringify(emitted).length, route).toBeLessThan(ANTHROPIC_GRAMMAR_CHAR_CEILING);
    }
  });
});
