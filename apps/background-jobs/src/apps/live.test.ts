import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppRenderedBlockSchema } from "@reintersect/api/apps";
import { IntegrationReferenceBlocks, projectReferenceBlock } from "@reintersect/effect/services";
import { validateBlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi";
import { Effect, Option, Schema } from "effect";
import { IntegrationReferenceBlocksLive } from "#apps/live";

const tree = (...content: ReadonlyArray<unknown>) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Production deploy" },
  content,
});

const project = (json: unknown) =>
  Effect.flatMap(IntegrationReferenceBlocks, (blocks) => blocks.project(json)).pipe(
    Effect.provide(IntegrationReferenceBlocksLive),
  );

describe("IntegrationReferenceBlocksLive", () => {
  it.effect("stores a tree without the app's image hosts, valid as a stored tree", () =>
    Effect.gen(function* () {
      const projected = yield* project(
        tree(
          {
            type: "uiImage",
            attrs: {
              src: "https://images.example.com/graph.png",
              alt: "Build graph",
              aspect: "16:9",
              size: "md",
            },
          },
          {
            type: "uiText",
            content: [
              { type: "text", text: "Owner " },
              {
                type: "uiPerson",
                attrs: { name: "Ada", avatarSrc: "https://avatars.example.com/ada.png" },
              },
            ],
          },
        ),
      );

      expect(JSON.stringify(projected.block)).not.toMatch(/example\.com/u);
      expect(yield* validateBlockUiDocument(projected.block, { stored: true })).toEqual(
        projected.block,
      );
      expect(projected.block).toMatchObject({
        content: [
          { type: "uiText", attrs: { muted: true }, content: [{ text: "Build graph" }] },
          { type: "uiText", content: [{ text: "Owner " }, { type: "uiPerson" }] },
        ],
      });
    }),
  );

  it.effect("keeps a read-only tree as the stored reference block", () =>
    Effect.gen(function* () {
      const rendered = yield* Schema.decodeUnknown(ReintersectAppRenderedBlockSchema)({
        tree: tree(
          { type: "uiText", content: [{ type: "text", text: "Ready in production" }] },
          {
            type: "uiImage",
            attrs: {
              src: "https://images.example.com/graph.png",
              alt: "Build graph",
              aspect: "16:9",
              size: "md",
            },
          },
        ),
        actions: {},
      });

      const block = yield* projectReferenceBlock(rendered, {
        appId: "app_1",
        kind: "deployment",
      }).pipe(Effect.provide(IntegrationReferenceBlocksLive));

      expect(Option.isSome(block)).toBe(true);
      expect(JSON.stringify(Option.getOrNull(block))).not.toMatch(/images\.example\.com/u);
    }),
  );

  it.effect("refuses a tree that is invalid app output", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(project(tree({ type: "uiScript" })));

      expect(error._tag).toBe("IntegrationReferenceBlockInvalidError");
    }),
  );
});
