import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { PROMOTED_TITLE_MAX_LENGTH } from "#chatImport/constants";
import { provisionalChatTitle } from "#connect/chat/content";

const CREATED_AT = new Date("2026-10-04T12:00:00.000Z");

const provisional = (plainText: string) =>
  provisionalChatTitle({ provider: "discord", plainText, createdAt: CREATED_AT });

describe("provisionalChatTitle", () => {
  it.effect("takes only the first line of a multi-line message", () =>
    Effect.gen(function* () {
      expect(yield* provisional("Release checklist\n- tag the build\n- push the tag")).toBe(
        "Release checklist",
      );
    }),
  );

  it.effect("cuts a long first sentence at a word within the title length", () =>
    Effect.gen(function* () {
      const title = yield* provisional(`${"migration ".repeat(20)}is stuck`);

      expect(title.length).toBeLessThanOrEqual(PROMOTED_TITLE_MAX_LENGTH);
      expect(title).not.toContain("\n");
      expect(title.endsWith("…")).toBe(true);
    }),
  );
});
