import { describe, expect, it } from "@effect/vitest";
import { Node } from "@tiptap/pm/model";
import { Effect, Either, Schema } from "effect";
import { AUDIENCE_SLOT_TREE, actionButton, actions, block, line, node } from "./__fixtures__";
import { BlockUiDocumentSchema } from "./document.ts";
import { blockUiText } from "./projection.ts";
import { sanitizeBlockUiDocument } from "./sanitize.ts";
import { blockUiSchema } from "./schema.ts";
import { validateBlockUiDocument } from "./validate.ts";

const storedIssue = (json: unknown) =>
  validateBlockUiDocument(json, { stored: true }).pipe(
    Effect.flip,
    Effect.map(({ reason, path, message }) => ({ reason, path, message })),
  );

describe("uiAudienceSlot", () => {
  it.effect("is accepted in stored trees", () =>
    Effect.gen(function* () {
      expect(yield* validateBlockUiDocument(AUDIENCE_SLOT_TREE, { stored: true })).toEqual(
        AUDIENCE_SLOT_TREE,
      );
    }),
  );

  it.effect("is reserved for Reintersect in integration output", () =>
    Effect.gen(function* () {
      const error = yield* validateBlockUiDocument(AUDIENCE_SLOT_TREE).pipe(Effect.flip);

      expect(error.issues.map(({ reason, path, message }) => ({ reason, path, message }))).toEqual(
        [
          ["content", 1],
          ["content", 2, "content", 1],
          ["content", 3, "content", 1, "content", 0],
          ["content", 4, "content", 0],
        ].map((path) => ({
          reason: "invalidContent",
          path,
          message: "Audience slot is reserved for Reintersect",
        })),
      );
    }),
  );

  it("is rejected by BlockUiDocumentSchema", () => {
    expect(
      Either.isLeft(Schema.decodeUnknownEither(BlockUiDocumentSchema)(AUDIENCE_SLOT_TREE)),
    ).toBe(true);
  });

  it.effect.each([
    ["a missing slot", node("uiAudienceSlot"), ["content", 0, "attrs", "slot"]],
    [
      "a malformed slot",
      node("uiAudienceSlot", { slot: "slot one" }),
      ["content", 0, "attrs", "slot"],
    ],
    [
      "an audience on the slot",
      node("uiAudienceSlot", { slot: "slot_0", audience: { kind: "creator" } }),
      ["content", 0, "attrs", "audience"],
    ],
  ] as const)("rejects %s", ([, slot, path]) =>
    Effect.gen(function* () {
      expect(yield* storedIssue(block(slot))).toMatchObject({ reason: "invalidAttrs", path });
    }),
  );

  it.effect("rejects content inside a slot", () =>
    Effect.gen(function* () {
      expect(
        yield* storedIssue(block(node("uiAudienceSlot", { slot: "slot_0" }, [line("Hidden")]))),
      ).toEqual({
        reason: "invalidContent",
        path: ["content", 0, "content", 0],
        message: "Audience slot can't hold <Text> here",
      });
    }),
  );

  it.effect("rejects a slot in the action zone that holds two buttons", () =>
    Effect.gen(function* () {
      expect(
        yield* storedIssue(
          block(
            line("Release"),
            actions(
              node("uiAudienceSlot", { slot: "slot_0" }, [
                actionButton("Merge", "a0"),
                actionButton("Close", "a1"),
              ]),
            ),
          ),
        ),
      ).toEqual({
        reason: "invalidContent",
        path: ["content", 1, "content", 0, "content", 0],
        message: "Audience slot can't hold <Button> here",
      });
    }),
  );

  it.effect("accepts slots for single buttons and the menu of the action zone", () =>
    Effect.gen(function* () {
      const document = block(
        line("Release"),
        actions(
          actionButton("Open", "a0"),
          node("uiAudienceSlot", { slot: "slot_0" }),
          node("uiAudienceSlot", { slot: "slot_1" }),
        ),
      );

      expect(yield* validateBlockUiDocument(document, { stored: true })).toEqual(document);
    }),
  );

  it.effect("rejects a slot used twice", () =>
    Effect.gen(function* () {
      expect(
        yield* storedIssue(
          block(
            node("uiAudienceSlot", { slot: "slot_0" }),
            node("uiStack", undefined, [node("uiAudienceSlot", { slot: "slot_0" })]),
          ),
        ),
      ).toEqual({
        reason: "invalidContent",
        path: ["content", 1, "content", 0],
        message: "Audience slot slot_0 is used twice",
      });
    }),
  );

  it("survives sanitizing as an empty atom", () => {
    const sanitized = sanitizeBlockUiDocument({
      ...block(line("Public")),
      content: [
        line("Public"),
        { type: "uiAudienceSlot", attrs: { slot: "slot_0" }, content: [line("x")] },
      ],
    });

    expect(sanitized.content[1]).toEqual({ type: "uiAudienceSlot", attrs: { slot: "slot_0" } });
    expect(() => Node.fromJSON(blockUiSchema(), sanitized).check()).not.toThrow();
  });

  it("projects to nothing", () => {
    expect(blockUiText(AUDIENCE_SLOT_TREE)).toBe(
      "Release checklist\nEveryone\nSteps everyone can see\nLeft\n[Open]",
    );
  });
});
