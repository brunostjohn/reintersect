/** @jsxImportSource @reintersect/jsx */

import { describe, expect, it } from "@effect/vitest";
import { Document, Paragraph } from "@reintersect/jsx";
import { inspectReintersectDocumentInput, renderReintersect } from "@reintersect/jsx/internal";
import { Effect } from "effect";
import { createNodeElement } from "@/ast";

const MENTION_PATH = ["children", 0, "children", 0] as const;

const renderMention = (properties: unknown) =>
  renderReintersect(
    <Document>
      <Paragraph>{createNodeElement("mention", properties)}</Paragraph>
    </Document>,
  );

describe("Mention", () => {
  it.effect("renders a circle slug as an unresolved slug reference", () =>
    Effect.gen(function* () {
      const input = yield* renderMention({ slug: "All-Hands_2026", type: "circle" });

      expect(inspectReintersectDocumentInput(input)).toEqual({
        content: [
          {
            content: [
              {
                attrs: {
                  contextLabel: null,
                  emoji: null,
                  itemType: "circle",
                  slug: "All-Hands_2026",
                  text: null,
                },
                type: "mention",
              },
            ],
            type: "paragraph",
          },
        ],
        type: "doc",
      });
    }),
  );

  it.effect("preserves ID references for every mention type", () =>
    Effect.forEach(["circle", "conversation", "person"] as const, (type) =>
      Effect.gen(function* () {
        const input = yield* renderMention({ id: `${type}-id`, type });
        const mention = inspectReintersectDocumentInput(input).content?.[0]?.content?.[0];

        expect(mention?.attrs).toEqual({
          contextLabel: null,
          emoji: null,
          id: `${type}-id`,
          itemType: type,
          text: null,
        });
        expect(mention?.attrs).not.toHaveProperty("slug");
      }),
    ),
  );

  it.effect("rejects invalid reference combinations with semantic reasons and paths", () => {
    const cases = [
      {
        path: [...MENTION_PATH, "properties", "type"],
        properties: { type: "team", unexpected: true },
        reason: "invalid-type",
      },
      {
        path: [...MENTION_PATH, "properties"],
        properties: { type: "circle" },
        reason: "missing-reference",
      },
      {
        path: [...MENTION_PATH, "properties"],
        properties: { id: "circle-id", slug: "all-hands", type: "circle" },
        reason: "conflicting-reference",
      },
      {
        path: [...MENTION_PATH, "properties"],
        properties: { id: undefined, slug: "all-hands", type: "circle" },
        reason: "conflicting-reference",
      },
      {
        path: [...MENTION_PATH, "properties", "slug"],
        properties: { slug: "all-hands", type: "person" },
        reason: "slug-not-allowed",
      },
      {
        path: [...MENTION_PATH, "properties", "slug"],
        properties: { slug: "all-hands", type: "conversation" },
        reason: "slug-not-allowed",
      },
      {
        path: [...MENTION_PATH, "properties", "id"],
        properties: { id: " ", type: "circle" },
        reason: "invalid-id",
      },
      {
        path: [...MENTION_PATH, "properties", "id"],
        properties: { id: undefined, type: "circle" },
        reason: "invalid-id",
      },
      {
        path: [...MENTION_PATH, "properties", "slug"],
        properties: { slug: undefined, type: "circle" },
        reason: "invalid-slug",
      },
    ] as const;

    return Effect.forEach(cases, ({ path, properties, reason }) =>
      Effect.gen(function* () {
        const error = yield* renderMention(properties).pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: "ReintersectDocumentInvalidMentionError",
          path,
          reason,
        });
      }),
    );
  });

  it.effect("rejects malformed slugs without trimming or normalization", () => {
    const invalidSlugs = [
      "",
      " all-hands",
      "all hands",
      "all-hånds",
      "all.hands",
      "a".repeat(129),
      42,
    ];

    return Effect.forEach(invalidSlugs, (slug) =>
      Effect.gen(function* () {
        const error = yield* renderMention({ slug, type: "circle" }).pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: "ReintersectDocumentInvalidMentionError",
          path: [...MENTION_PATH, "properties", "slug"],
          reason: "invalid-slug",
        });
      }),
    );
  });

  it.effect("accepts the maximum slug length", () =>
    Effect.gen(function* () {
      const slug = "a".repeat(128);
      const input = yield* renderMention({ slug, type: "circle" });
      const mention = inspectReintersectDocumentInput(input).content?.[0]?.content?.[0];

      expect(mention?.attrs?.slug).toBe(slug);
    }),
  );
});
