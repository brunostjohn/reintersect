import { describe, expect, it } from "@effect/vitest";
import { toJsonSchema7 } from "@reintersect/effect/ai";
import { Array, Order, Record, Schema } from "effect";
import { STORY_THEME_MAX_SPLITS } from "#stories/themes/judgePrompt";
import { StoryThemeJudgeOutputSchema } from "#stories/themes/judgeSchemas";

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

describe("StoryThemeJudgeOutputSchema", () => {
  it("requires every field of every object, as strict JSON mode needs", () => {
    const nodes = objectNodes(toJsonSchema7(StoryThemeJudgeOutputSchema) as JsonSchemaNode);

    expect(nodes).toHaveLength(4);
    expect(
      Array.map(nodes, ({ required, additionalProperties }) => ({
        required: sorted(required ?? []),
        additionalProperties,
      })),
    ).toStrictEqual(
      Array.map(nodes, ({ properties }) => ({
        required: sorted(Record.keys(properties ?? {})),
        additionalProperties: false,
      })),
    );
  });

  it("decodes a judgement with null story, title and emoji", () => {
    const judgement = {
      clusters: [
        {
          cluster: "c1",
          verdict: "one_off",
          story: null,
          title: null,
          emoji: null,
          longRunning: 0.1,
          confidence: 0.8,
          outliers: [],
          splitInto: [],
          reason: "One question, answered the same day.",
        },
      ],
      mergeHints: [],
    };

    expect(Schema.decodeUnknownSync(StoryThemeJudgeOutputSchema)(judgement)).toStrictEqual(
      judgement,
    );
  });

  it("decodes an umbrella cluster split into as many areas as the cap allows", () => {
    const areas = Array.makeBy(STORY_THEME_MAX_SPLITS, (index) => ({
      title: `Area ${index + 1}`,
      emoji: "📌",
      units: [`u${index * 2 + 1}`, `u${index * 2 + 2}`],
    }));
    const judgement = {
      clusters: [
        {
          cluster: "c1",
          verdict: "new_story",
          story: null,
          title: "Interface usability",
          emoji: "🧭",
          longRunning: 0.8,
          confidence: 0.9,
          outliers: [],
          splitInto: areas,
          reason: "Each area has its own people and its own fixes.",
        },
      ],
      mergeHints: [],
    };

    expect(STORY_THEME_MAX_SPLITS).toBe(4);
    expect(
      Schema.decodeUnknownSync(StoryThemeJudgeOutputSchema)(judgement).clusters[0]?.splitInto,
    ).toHaveLength(STORY_THEME_MAX_SPLITS);
  });
});
