import { describe, expect, it } from "@effect/vitest";
import { Array, type Context, JSONSchema, Schema } from "effect";
import { Remember } from "#ai/tools/remember";
import { SearchMemories } from "#ai/tools/searchMemories";
import { SearchReintersect } from "#ai/tools/searchReintersect";
import { DirectRemember, DirectSearchMemories, DirectSearchReintersect } from "./scopedTools.ts";

interface ToolDefinition {
  readonly name: string;
  readonly description?: string | undefined;
  readonly parametersSchema: Schema.Schema.AnyNoContext;
  readonly successSchema: unknown;
  readonly failureSchema: unknown;
  readonly annotations: Context.Context<never>;
}

interface ToolPair {
  readonly shared: ToolDefinition;
  readonly direct: ToolDefinition;
}

interface ParametersJsonSchema {
  readonly properties: Record<string, unknown>;
}

const PAIRS: ReadonlyArray<ToolPair> = [
  { shared: SearchReintersect, direct: DirectSearchReintersect },
  { shared: SearchMemories, direct: DirectSearchMemories },
  { shared: Remember, direct: DirectRemember },
];

const propertiesOf = ({ parametersSchema }: ToolDefinition) =>
  (JSONSchema.make(parametersSchema) as unknown as ParametersJsonSchema).properties;

const changedProperties = ({ shared, direct }: ToolPair) => {
  const before = propertiesOf(shared);
  const after = propertiesOf(direct);

  return Array.filter(
    Object.keys(before),
    (name) => JSON.stringify(before[name]) !== JSON.stringify(after[name]),
  );
};

describe("the shared tools as a direct conversation gets them", () => {
  it("search direct messages by kind, alone or with every other kind", () => {
    const decode = Schema.decodeUnknownEither(DirectSearchReintersect.parametersSchema);
    const kinds = [
      "appObject",
      "call",
      "circle",
      "conversation",
      "decision",
      "directMessage",
      "file",
      "importedMessage",
      "person",
      "reply",
    ];

    expect(decode({ query: "invoice", kinds: ["directMessage"] })._tag).toBe("Right");
    expect(decode({ query: "invoice", kinds })._tag).toBe("Right");
    expect(decode({ query: "invoice", kinds: [...kinds, "file"] })._tag).toBe("Left");
    expect(JSON.stringify(propertiesOf(DirectSearchReintersect).kinds)).toContain(
      "ReadDirectMessages",
    );
  });

  it("remember for the pair and search the pair's memory", () => {
    const remember = Schema.decodeUnknownEither(DirectRemember.parametersSchema);
    const search = Schema.decodeUnknownEither(DirectSearchMemories.parametersSchema);

    expect(
      remember({ text: "We agreed on Thursdays.", kind: "knowledge", scope: "pair" })._tag,
    ).toBe("Right");
    expect(search({ query: "what did we agree", scope: "pair" })._tag).toBe("Right");
    expect(search({ query: "what did we agree" })._tag).toBe("Right");
  });

  it("stand in for the shared tool: same name, description, result and status text", () => {
    expect(
      Array.filter(
        PAIRS,
        ({ shared, direct }) =>
          direct.name !== shared.name ||
          direct.description !== shared.description ||
          direct.successSchema !== shared.successSchema ||
          direct.failureSchema !== shared.failureSchema ||
          direct.annotations !== shared.annotations,
      ),
    ).toStrictEqual([]);
  });

  it("change no parameter but the one that names the direct conversation", () => {
    expect(Array.map(PAIRS, changedProperties)).toStrictEqual([["kinds"], ["scope"], ["scope"]]);
    expect(Array.map(PAIRS, ({ direct }) => Object.keys(propertiesOf(direct)))).toStrictEqual(
      Array.map(PAIRS, ({ shared }) => Object.keys(propertiesOf(shared))),
    );
  });
});
