/** @jsxImportSource @reintersect/sdk */

import type { ReintersectDocument } from "@reintersect/api";
import { describe, expect, it } from "@effect/vitest";
import { Document, File, Image } from "@reintersect/sdk";
import { Effect } from "effect";
import { prepareReplyDocument } from "./document";

describe("reply documents", () => {
  it.effect("uploads source assets and writes canonical stored attributes", () =>
    Effect.gen(function* () {
      const content = yield* prepareReplyDocument(
        <Document>
          <Image alt="Graph" name="graph.png" source={new Uint8Array([1, 2, 3])} type="image/png" />
          <File assetId="existing-file" />
        </Document>,
        {
          upload: (asset) =>
            Effect.succeed({
              id: "uploaded-image",
              mimeType: asset.type,
              name: asset.name,
              size: 3,
            }),
        },
      );

      expect(content).toEqual({
        content: [
          {
            attrs: {
              alt: "Graph",
              blurhash: null,
              height: null,
              id: "uploaded-image",
              src: "uploaded-image",
              title: "graph.png",
              width: null,
            },
            type: "image",
          },
          {
            attrs: {
              file: null,
              id: "existing-file",
              size: 0,
              title: null,
              type: null,
            },
            type: "file",
          },
        ],
        type: "doc",
      });
    }),
  );

  it.effect("passes a raw document through without a conversion model", () =>
    Effect.gen(function* () {
      const raw: ReintersectDocument = {
        content: [{ content: [{ text: "hello", type: "text" }], type: "paragraph" }],
        type: "doc",
      };
      const content = yield* prepareReplyDocument(raw, {
        strict: true,
        upload: () => Effect.die("unexpected upload"),
      });

      expect(content).toEqual(raw);
    }),
  );

  it.effect("returns a modeled error for malformed raw documents before traversal", () =>
    Effect.gen(function* () {
      const error = yield* prepareReplyDocument(null as never, {
        upload: () => Effect.die("unexpected upload"),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectSdkInvalidInputError",
        message: "The document input is invalid.",
        path: ["content"],
      });
    }),
  );

  it.effect("rejects JSX from another SDK entrypoint before upload", () =>
    Effect.gen(function* () {
      const foreignElement = {
        [Symbol.for("@reintersect/jsx/element-family")]: true,
      } as never;
      const error = yield* prepareReplyDocument(foreignElement, {
        upload: () => Effect.die("unexpected upload"),
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectSdkInvalidInputError",
        message: "The document was created by a different SDK entrypoint family.",
        path: ["content"],
      });
    }),
  );
});
