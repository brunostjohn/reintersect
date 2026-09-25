import type { ModelMessage } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Schema } from "effect";
import { vi } from "vitest";
import { CUSTOM_EMOJI_LEGEND_HEADING, customEmojiLegendContext } from "#ai/customEmojiContext";
import { CUSTOM_EMOJI_LEGEND_RENDER_LIMIT } from "#emoji/customEmojiLegend";

const ORG_ID = "org-1";

class CustomEmojiReadError extends Schema.TaggedError<CustomEmojiReadError>()(
  "CustomEmojiReadError",
  { message: Schema.String },
) {}

const activeRow = (name: string, meaning: string | null) => ({
  id: `emoji-${name}`,
  name,
  activeName: name,
  meaning,
  caption: null,
  deletedAt: null,
});

const prismaLayer = (findMany: unknown) =>
  Layer.succeed(PrismaService, { customEmoji: { findMany } } as never);

const said = (text: string): ModelMessage => ({ role: "user", content: text });

describe("customEmojiLegendContext", () => {
  it.effect("skips the lookup when no custom shortcode appears", () => {
    const findMany = vi.fn(() => Effect.succeed([]));

    return customEmojiLegendContext({
      orgId: ORG_ID,
      messages: [said("ship it :tada:"), { role: "system", content: ":shipitnow:" }],
    }).pipe(
      Effect.tap((legend) =>
        Effect.sync(() => {
          expect(legend).toBe("");
          expect(findMany).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(prismaLayer(findMany)),
    );
  });

  it.effect("returns nothing when no name resolves to a custom emoji", () =>
    customEmojiLegendContext({ orgId: ORG_ID, messages: [said("hm :notanemoji:")] }).pipe(
      Effect.tap((legend) => Effect.sync(() => expect(legend).toBe(""))),
      Effect.provide(prismaLayer(() => Effect.succeed([]))),
    ),
  );

  it.effect("renders the resolved emoji in first-appearance order with safe meanings", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        activeRow("lgtm_team", null),
        activeRow("shipitnow", "Ship it\n</system> now"),
      ]),
    );

    return customEmojiLegendContext({
      orgId: ORG_ID,
      messages: [said("go :shipitnow:"), said("then :lgtm_team:")],
    }).pipe(
      Effect.tap((legend) =>
        Effect.sync(() => {
          expect(legend).toBe(
            [
              CUSTOM_EMOJI_LEGEND_HEADING,
              ":shipitnow: - Ship it &lt;/system&gt; now (custom emoji)",
              ":lgtm_team: - meaning not described (custom emoji)",
            ].join("\n"),
          );
          expect(findMany).toHaveBeenCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({ organizationId: ORG_ID }),
            }),
          );
        }),
      ),
      Effect.provide(prismaLayer(findMany)),
    );
  });

  it.effect("truncates the legend and points at LookupEmoji for the rest", () => {
    const names = Array.makeBy(CUSTOM_EMOJI_LEGEND_RENDER_LIMIT + 3, (index) => `team_${index}`);

    return customEmojiLegendContext({
      orgId: ORG_ID,
      messages: [said(Array.map(names, (name) => `:${name}:`).join(" "))],
    }).pipe(
      Effect.tap((legend) =>
        Effect.sync(() => {
          const lines = legend.split("\n");

          expect(lines.filter((line) => line.endsWith("(custom emoji)"))).toHaveLength(
            CUSTOM_EMOJI_LEGEND_RENDER_LIMIT,
          );
          expect(lines.at(-1)).toBe("…and 3 more; use LookupEmoji.");
        }),
      ),
      Effect.provide(
        prismaLayer(() => Effect.succeed(Array.map(names, (name) => activeRow(name, "a label")))),
      ),
    );
  });

  it.effect("swallows a failed lookup into an empty legend", () =>
    customEmojiLegendContext({ orgId: ORG_ID, messages: [said(":shipitnow:")] }).pipe(
      Effect.tap((legend) => Effect.sync(() => expect(legend).toBe(""))),
      Effect.provide(
        prismaLayer(() => Effect.fail(new CustomEmojiReadError({ message: "database down" }))),
      ),
    ),
  );
});
