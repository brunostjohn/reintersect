import { Either, JSONSchema, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { StartPreview } from "./previewTools";

interface JsonSchemaNode {
  readonly description?: string;
  readonly required?: ReadonlyArray<string>;
  readonly properties?: Record<string, JsonSchemaNode | undefined>;
  readonly items?: JsonSchemaNode;
  readonly anyOf?: ReadonlyArray<unknown>;
}

const decode = Schema.decodeUnknownEither(StartPreview.parametersSchema);

const PUBLISHED = { ports: [{ port: 3000, protocol: "http" }] };

const PORT_LABEL_DESCRIPTION = "Short label shown on the preview card.";

describe("StartPreview parameters", () => {
  it("reads a placeholder commandId or port label as absent", () => {
    expect(decode({ ports: [{ port: 3000, name: "" }], commandId: null })).toStrictEqual(
      Either.right(PUBLISHED),
    );
    expect(decode({ ports: [{ port: 3000, name: "none" }], commandId: "none" })).toStrictEqual(
      Either.right(PUBLISHED),
    );
    expect(decode({ ports: [{ port: 3000, name: null }], commandId: "   " })).toStrictEqual(
      Either.right(PUBLISHED),
    );
    expect(decode({ ports: [{ port: 3000 }] })).toStrictEqual(Either.right(PUBLISHED));
  });

  it("keeps a real commandId and port label", () => {
    expect(
      decode({ ports: [{ port: 3000, name: "  Web  " }], commandId: " command-1 " }),
    ).toStrictEqual(
      Either.right({
        ports: [{ port: 3000, protocol: "http", name: "Web" }],
        commandId: "command-1",
      }),
    );
  });

  it("offers the nested port label as a nullable string the model can always fill", () => {
    const schema = JSONSchema.make(StartPreview.parametersSchema) as unknown as JsonSchemaNode;
    const item = schema.properties?.ports?.items;

    expect(item?.required ?? []).not.toContain("name");
    expect(item?.properties?.name?.description).toBe(PORT_LABEL_DESCRIPTION);
    expect(item?.properties?.name?.anyOf).toStrictEqual([
      { type: "string", description: PORT_LABEL_DESCRIPTION },
      { type: "null" },
    ]);
  });

  it("keeps the unique-port rule and the strict bounds behind the placeholders", () => {
    expect(Either.isLeft(decode({ ports: [{ port: 3000 }, { port: 3000 }] }))).toBe(true);
    expect(Either.isLeft(decode({ ports: [{ port: 3000, name: "x".repeat(81) }] }))).toBe(true);
    expect(Either.isLeft(decode({ commandId: "x".repeat(257) }))).toBe(true);
  });
});
