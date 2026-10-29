import { describe, expect, it } from "@effect/vitest";
import { toJsonSchema7 } from "@reintersect/effect/ai";
import { Array, Either, Order, Record, Schema, Struct } from "effect";
import {
  NoChangeSchema,
  STORY_WRITER_PHASES,
  SubmitStoryUpdateSchema,
} from "#stories/write/contract";
import {
  addGatedNowSentence,
  addHistory,
  deleteBlock,
  evidenceChart,
  foldHistory,
  insertChart,
  insertMessageRun,
  insertSection,
  retitle,
  reviseBlock,
  rewriteNow,
  setStatus,
  submitted,
} from "#stories/write/testFixtures";

interface JsonSchemaNode {
  readonly properties?: { readonly [key: string]: JsonSchemaNode };
  readonly required?: ReadonlyArray<string>;
  readonly additionalProperties?: boolean;
  readonly items?: JsonSchemaNode;
  readonly anyOf?: ReadonlyArray<JsonSchemaNode>;
}

const objectNodes = (node: JsonSchemaNode): ReadonlyArray<JsonSchemaNode> => [
  ...(node.properties === undefined ? [] : [node]),
  ...Array.flatMap(Record.values(node.properties ?? {}), objectNodes),
  ...(node.items === undefined ? [] : objectNodes(node.items)),
  ...Array.flatMap(node.anyOf ?? [], objectNodes),
];

const sorted = (keys: ReadonlyArray<string>) => Array.sort(keys, Order.string);

const strictness = (nodes: ReadonlyArray<JsonSchemaNode>) => ({
  actual: Array.map(nodes, ({ required, additionalProperties }) => ({
    required: sorted(required ?? []),
    additionalProperties,
  })),
  expected: Array.map(nodes, ({ properties }) => ({
    required: sorted(Record.keys(properties ?? {})),
    additionalProperties: false,
  })),
});

const everyOp = submitted([
  rewriteNow(),
  addGatedNowSentence(),
  addHistory(),
  foldHistory(["h1", "h2"]),
  reviseBlock("b1", { overridesHuman: true, contradictingEvidence: ["e2"] }),
  insertSection("title", { heading: null }),
  deleteBlock("b2"),
  setStatus({ waitingOn: ["member_b"], phase: "waiting" }),
  setStatus({ whereStands: null }),
  retitle(),
  insertChart("title"),
  insertChart("b1", {
    chartKind: "bar",
    data: evidenceChart(
      [
        { label: "Week 1", value: 1200 },
        { label: "Week 2", value: 45 },
      ],
      "e6",
    ),
  }),
  insertMessageRun("title", { heading: "Timing" }),
]);

describe("SubmitStoryUpdateSchema", () => {
  it("requires every field of every object, as strict JSON mode needs", () => {
    const schema = toJsonSchema7(SubmitStoryUpdateSchema);
    const nodes = objectNodes(schema as JsonSchemaNode);
    const { actual, expected } = strictness(nodes);

    expect(JSON.stringify(schema)).not.toContain("$ref");
    expect(nodes).toHaveLength(27);
    expect(actual).toStrictEqual(expected);
  });

  it("decodes an update that uses every op", () => {
    expect(Schema.decodeUnknownSync(SubmitStoryUpdateSchema)(everyOp)).toStrictEqual(everyOp);
  });

  it("rejects an op missing a field, since nothing is optional", () => {
    const withoutEvidence = Struct.omit(reviseBlock("b1"), "contradictingEvidence");

    expect(
      Either.isLeft(
        Schema.decodeUnknownEither(SubmitStoryUpdateSchema)(submitted([withoutEvidence as never])),
      ),
    ).toBe(true);
  });

  it("never offers quiet as a status", () => {
    expect(STORY_WRITER_PHASES).toStrictEqual(["discussing", "waiting", "doing", "done"]);
    expect(
      Either.isLeft(
        Schema.decodeUnknownEither(SubmitStoryUpdateSchema)(
          submitted([{ ...setStatus(), phase: "quiet" as never }]),
        ),
      ),
    ).toBe(true);
  });
});

describe("NoChangeSchema", () => {
  it("is one strict object with a closed reason", () => {
    const nodes = objectNodes(toJsonSchema7(NoChangeSchema) as JsonSchemaNode);
    const { actual, expected } = strictness(nodes);

    expect(nodes).toHaveLength(1);
    expect(actual).toStrictEqual(expected);
    expect(Schema.decodeUnknownSync(NoChangeSchema)({ reason: "already_covered" })).toStrictEqual({
      reason: "already_covered",
    });
    expect(Either.isLeft(Schema.decodeUnknownEither(NoChangeSchema)({ reason: "bored" }))).toBe(
      true,
    );
  });
});
