import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  CUSTOM_EMOJI_TEXTS_LEGEND_HEADING,
  customEmojiForTexts,
  customEmojiLegendForTexts,
} from "#emoji/legendForTexts";

const legendRow = (name: string, meaning: string | null) => ({
  id: `emoji-${name}`,
  name,
  activeName: name,
  meaning,
  caption: null,
  deletedAt: null,
});

const prismaWith = (findMany: () => unknown) =>
  Layer.succeed(PrismaService, { customEmoji: { findMany } } as never);

const connectionFailure = new PrismaConnectionError({
  cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
    code: "P2024",
    clientVersion: "7",
  }),
  operation: "findMany",
  model: "CustomEmoji",
});

describe("customEmojiLegendForTexts", () => {
  it.effect("renders nothing and skips the lookup when no custom shortcode appears", () => {
    const findMany = vi.fn(() => Effect.succeed([]));

    return Effect.gen(function* () {
      const legend = yield* customEmojiLegendForTexts({
        orgId: "org-1",
        texts: ["Nice work :tada:", "no emoji here"],
      });

      expect(legend).toBe("");
      expect(findMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(prismaWith(findMany)));
  });

  it.effect("renders the legend under its heading with prompt-safe meanings", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        legendRow("shipitnow", "<b>ready</b> to release"),
        legendRow("lgtm_team", null),
      ]),
    );

    return Effect.gen(function* () {
      const legend = yield* customEmojiLegendForTexts({
        orgId: "org-1",
        texts: ["Friday :shipitnow:", "reply :lgtm_team:"],
      });

      expect(legend).toBe(
        [
          CUSTOM_EMOJI_TEXTS_LEGEND_HEADING,
          ":shipitnow: - &lt;b&gt;ready&lt;/b&gt; to release (custom emoji)",
          ":lgtm_team: - meaning not described (custom emoji)",
        ].join("\n"),
      );
    }).pipe(Effect.provide(prismaWith(findMany)));
  });

  it.effect("yields an empty legend when the lookup fails", () =>
    Effect.gen(function* () {
      const legend = yield* customEmojiLegendForTexts({ orgId: "org-1", texts: [":shipitnow:"] });

      expect(legend).toBe("");
    }).pipe(Effect.provide(prismaWith(() => Effect.fail(connectionFailure)))),
  );
});

describe("customEmojiForTexts", () => {
  it.effect("returns raw entries so the prompt owns escaping", () =>
    Effect.gen(function* () {
      const entries = yield* customEmojiForTexts({ orgId: "org-1", texts: [":shipitnow:"] });

      expect(entries).toEqual([{ name: "shipitnow", meaning: "<b>ready</b>", removed: false }]);
    }).pipe(
      Effect.provide(prismaWith(() => Effect.succeed([legendRow("shipitnow", "<b>ready</b>")]))),
    ),
  );
});
