import { describe, expect, it } from "@effect/vitest";
import { Node } from "@tiptap/pm/model";
import { Effect } from "effect";
import { BLOCK_UI_NODE_FIXTURES, block, node, STORED_MEDIA_TREE, text } from "./__fixtures__";
import { blockUiText } from "./projection.ts";
import { sanitizeBlockUiDocument } from "./sanitize.ts";
import { blockUiSchema } from "./schema.ts";
import { validateBlockUiDocument } from "./validate.ts";

const APP_IMAGE = {
  src: "https://example.com/graph.png",
  alt: "Build graph",
  aspect: "16:9",
  size: "md",
};

const STORED_IMAGE = { assetId: "asset_graph", alt: "Build graph", aspect: "16:9", size: "md" };

const issues = (json: unknown, stored = false) =>
  validateBlockUiDocument(json, { stored }).pipe(
    Effect.flip,
    Effect.map((error) => error.issues.map(({ reason, path }) => ({ reason, path }))),
  );

const withoutEmptyAttrs = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (key, field) =>
      key === "attrs" && Object.values(field).every((entry) => entry === undefined)
        ? undefined
        : field,
    ),
  );

const personLine = (attrs: Record<string, unknown>) =>
  block(node("uiText", undefined, [text("Owner "), node("uiPerson", attrs)]));

describe("app output images", () => {
  it.effect("carry https sources", () =>
    Effect.gen(function* () {
      expect(yield* validateBlockUiDocument(block(node("uiImage", APP_IMAGE)))).toEqual(
        block(node("uiImage", APP_IMAGE)),
      );
    }),
  );

  it.effect.each([
    ["an image asset id", block(node("uiImage", STORED_IMAGE)), ["content", 0, "attrs", "assetId"]],
    [
      "a non-https image source",
      block(node("uiImage", { ...APP_IMAGE, src: "http://example.com/graph.png" })),
      ["content", 0, "attrs", "src"],
    ],
    [
      "a person avatar asset id",
      personLine({ name: "Ada", avatarAssetId: "asset_ada" }),
      ["content", 0, "content", 1, "attrs", "avatarAssetId"],
    ],
    [
      "an avatar stack asset id",
      block(node("uiAvatarStack", { people: [{ name: "Ada", avatarAssetId: "asset_ada" }] })),
      ["content", 0, "attrs", "people", 0, "avatarAssetId"],
    ],
  ] as const)("reject %s", ([, json, path]) =>
    Effect.gen(function* () {
      expect(yield* issues(json)).toContainEqual({ reason: "invalidAttrs", path });
    }),
  );

  it.effect("reject a stored tree", () =>
    Effect.gen(function* () {
      expect(yield* issues(STORED_MEDIA_TREE)).toContainEqual({
        reason: "invalidAttrs",
        path: ["content", 3, "attrs", "assetId"],
      });
    }),
  );
});

describe("stored images", () => {
  it.effect("carry asset ids", () =>
    Effect.gen(function* () {
      expect(yield* validateBlockUiDocument(STORED_MEDIA_TREE, { stored: true })).toEqual(
        STORED_MEDIA_TREE,
      );
    }),
  );

  it("round-trip through the schema", () => {
    const parsed = Node.fromJSON(blockUiSchema(), STORED_MEDIA_TREE);

    parsed.check();
    expect(withoutEmptyAttrs(parsed.toJSON())).toEqual(STORED_MEDIA_TREE);
  });

  it.effect.each([
    [
      "an image source",
      block(node("uiImage", { ...STORED_IMAGE, src: APP_IMAGE.src })),
      ["content", 0, "attrs", "src"],
    ],
    [
      "an image that only has a source",
      block(node("uiImage", APP_IMAGE)),
      ["content", 0, "attrs", "src"],
    ],
    [
      "a person avatar source",
      personLine({ name: "Ada", avatarSrc: "https://avatars.example.com/ada.png" }),
      ["content", 0, "content", 1, "attrs", "avatarSrc"],
    ],
  ] as const)("reject %s", ([, json, path]) =>
    Effect.gen(function* () {
      expect(yield* issues(json, true)).toContainEqual({ reason: "invalidAttrs", path });
    }),
  );

  it.effect("reject the app fixtures that carry sources", () =>
    Effect.gen(function* () {
      expect(yield* issues(BLOCK_UI_NODE_FIXTURES.image, true)).toContainEqual({
        reason: "invalidAttrs",
        path: ["content", 0, "attrs", "src"],
      });
      expect(yield* issues(BLOCK_UI_NODE_FIXTURES.avatarStack, true)).toContainEqual({
        reason: "invalidAttrs",
        path: ["content", 0, "attrs", "people", 0, "avatarSrc"],
      });
    }),
  );
});

describe("image sources when sanitizing", () => {
  const mixed = block(
    node("uiImage", { ...STORED_IMAGE, src: APP_IMAGE.src }),
    node("uiText", undefined, [
      node("uiPerson", { name: "Ada", avatarSrc: "https://avatars.example.com/ada.png" }),
    ]),
    node("uiAvatarStack", {
      people: [{ name: "Ada", avatarAssetId: "asset_ada", avatarSrc: "https://a.example.com/x" }],
    }),
    node("uiTable", {
      label: "Owners",
      columns: [{ key: "owner", label: "Owner", kind: "person" }],
      rows: [{ key: "r", cells: { owner: { name: "Ada", avatarSrc: "https://a.example.com/x" } } }],
    }),
  );

  it("are dropped everywhere in stored trees", () => {
    expect(JSON.stringify(sanitizeBlockUiDocument(mixed, { stored: true }))).not.toMatch(
      /"(src|avatarSrc)"/u,
    );
    expect(sanitizeBlockUiDocument(mixed, { stored: true }).content[2]).toEqual(
      node("uiAvatarStack", { people: [{ name: "Ada", avatarAssetId: "asset_ada" }] }),
    );
  });

  it("are kept for app output", () => {
    expect(sanitizeBlockUiDocument(mixed).content).toEqual(mixed.content);
  });
});

describe("image projection", () => {
  it("reads alt text from app output and stored trees alike", () => {
    expect(blockUiText(block(node("uiImage", APP_IMAGE)))).toBe("[Image: Build graph]");
    expect(blockUiText(block(node("uiImage", STORED_IMAGE)))).toBe("[Image: Build graph]");
    expect(blockUiText(STORED_MEDIA_TREE)).toContain("Owner Ada Lovelace");
  });
});
