import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { ASSET_CALLER, accessibleAssetLayer } from "#testFixtures/accessibleAsset";
import { viewAssetModelOutput } from "./viewAssetModelOutput";

const image = {
  id: "asset-image",
  fileName: "diagram.png",
  mimeType: "image/png",
  fileSize: 3,
  memberId: ASSET_CALLER.memberId,
  width: null,
  transformStatus: null,
  transformRevision: 0,
  member: { organizationId: ASSET_CALLER.orgId },
};

const output = {
  assetId: "asset-image",
  fileName: "diagram.png",
  mediaCategory: "image" as const,
  fileSize: 3,
  delivery: "native" as const,
  url: "https://app.example/agents/conversation-1",
};

describe("viewAssetModelOutput", () => {
  it.effect("attaches the asset bytes as a native file part", () => {
    const test = accessibleAssetLayer({ files: [image] });

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        input: { assetId: "asset-image" },
        output,
      });

      expect(result).toStrictEqual({
        type: "content",
        value: [
          { type: "text", text: JSON.stringify(output) },
          {
            type: "file",
            mediaType: "image/png",
            filename: "diagram.png",
            data: { type: "data", data: new Uint8Array([1, 2, 3]) },
          },
        ],
      });
      expect(test.reads).toEqual(["org-1/agent-attachments/asset-image"]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("passes non-native results through as JSON without reading bytes", () => {
    const test = accessibleAssetLayer({ files: [image] });
    const textOutput = { ...output, delivery: "text" as const, text: "hello" };

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        input: { assetId: "asset-image" },
        output: textOutput,
      });

      expect(result).toStrictEqual({ type: "json", value: textOutput });
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.effect.each([
    {
      codingEnabled: true,
      note: "This file is larger than the 20 MB native input limit. Use DownloadAsset to put it in the sandbox and shrink it there.",
    },
    {
      codingEnabled: false,
      note: "This file is larger than the 20 MB native input limit. It cannot be inspected further in this conversation.",
    },
  ])(
    "downgrades to a note when the bytes exceed the native cap (coding $codingEnabled)",
    ({ codingEnabled, note }) => {
      const test = accessibleAssetLayer({
        files: [image],
        bytes: new Uint8Array(20 * 1024 * 1024 + 1),
      });

      return Effect.gen(function* () {
        const result = yield* viewAssetModelOutput({
          codingEnabled,
          input: { assetId: "asset-image" },
          output,
        });

        expect(result).toMatchObject({
          type: "json",
          value: { ...output, delivery: "unsupported", note },
        });
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.effect("returns error text when access was lost", () => {
    const test = accessibleAssetLayer({ files: [{ ...image, memberId: "member-2" }] });

    return Effect.gen(function* () {
      const result = yield* viewAssetModelOutput({
        codingEnabled: true,
        input: { assetId: "asset-image" },
        output,
      });

      expect(result.type).toBe("error-text");
      expect(JSON.parse(String(result.value))).toMatchObject({
        error: { _tag: "AssetNotFoundError", assetId: "asset-image" },
      });
      expect(test.reads).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });
});
