import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  BadgeAttrsSchema,
  ButtonAttrsSchema,
  ChoiceAttrsSchema,
  IconAttrsSchema,
  ToggleAttrsSchema,
} from "#isomorphic/blockUi/index.ts";
import { decodeAttrs, lenientAttrs } from "./attrs.ts";

const pmAttrs = (attrs: Record<string, unknown>) => ({
  buttonType: undefined,
  label: undefined,
  icon: undefined,
  iconOnly: undefined,
  intent: undefined,
  ...attrs,
});

describe("decodeAttrs", () => {
  it("decodes valid attrs unchanged", () => {
    expect(decodeAttrs(BadgeAttrsSchema, { label: "Passing", tone: "success" })).toEqual(
      Option.some({ label: "Passing", tone: "success" }),
    );
  });

  it("decodes ProseMirror attrs whose unset attributes are undefined", () => {
    expect(
      decodeAttrs(
        ButtonAttrsSchema,
        pmAttrs({ buttonType: "action", label: "Promote", action: { ref: "a0" } }),
      ),
    ).toEqual(Option.some({ buttonType: "action", label: "Promote", action: { ref: "a0" } }));
  });

  it("drops an invalid optional field and keeps the rest", () => {
    expect(
      decodeAttrs(BadgeAttrsSchema, { label: "Flaky", tone: "rainbow", swatch: "#d73a4a" }),
    ).toEqual(Option.some({ label: "Flaky", swatch: "#d73a4a" }));
    expect(decodeAttrs(ChoiceAttrsSchema, { value: "go", label: "Go", tone: "purple" })).toEqual(
      Option.some({ value: "go", label: "Go" }),
    );
  });

  it("drops decorations it cannot render instead of dropping the node", () => {
    expect(
      decodeAttrs(
        ButtonAttrsSchema,
        pmAttrs({
          buttonType: "copy",
          label: "Copy id",
          copy: "dpl_1",
          icon: "not-an-icon",
          iconOnly: true,
        }),
      ),
    ).toEqual(Option.some({ buttonType: "copy", label: "Copy id", copy: "dpl_1" }));
  });

  it("never invents a target or skips a confirm or a change handler it cannot read", () => {
    expect(
      decodeAttrs(ButtonAttrsSchema, pmAttrs({ buttonType: "action", label: "Promote" })),
    ).toEqual(Option.none());
    expect(
      decodeAttrs(
        ButtonAttrsSchema,
        pmAttrs({
          buttonType: "action",
          label: "Delete",
          action: { ref: "a0" },
          confirm: { title: "\u200B" },
        }),
      ),
    ).toEqual(Option.none());
    expect(
      decodeAttrs(
        ButtonAttrsSchema,
        pmAttrs({
          buttonType: "action",
          label: "Delete",
          action: { ref: "a0" },
          intent: "explode",
          confirm: { title: "Delete this deploy?" },
        }),
      ),
    ).toEqual(Option.none());
    expect(
      decodeAttrs(ToggleAttrsSchema, {
        input: "watch",
        label: "Watch",
        scope: "shared",
        onChange: { ref: "not a ref" },
      }),
    ).toEqual(Option.none());
  });

  it("returns none when a required field is invalid", () => {
    expect(decodeAttrs(BadgeAttrsSchema, { label: "", tone: "info" })).toEqual(Option.none());
  });

  it("returns none for attrs that are not a record", () => {
    expect(decodeAttrs(BadgeAttrsSchema, "Passing")).toEqual(Option.none());
    expect(decodeAttrs(ChoiceAttrsSchema, null)).toEqual(Option.none());
  });

  it("leaves whole-struct filters to the caller's fallback schema", () => {
    const attrs = { name: "info", tone: "danger" };

    expect(decodeAttrs(IconAttrsSchema, attrs)).toEqual(Option.none());
    expect(decodeAttrs(IconAttrsSchema.from, attrs)).toEqual(Option.some(attrs));
  });

  it("keeps a destructive action that has its confirm", () => {
    const attrs = {
      buttonType: "action",
      label: "Delete",
      action: { ref: "a0" },
      intent: "destructive",
      confirm: { title: "Delete this deploy?" },
    };

    expect(decodeAttrs(ButtonAttrsSchema, pmAttrs(attrs))).toEqual(Option.some(attrs));
  });
});

describe("lenientAttrs", () => {
  it("falls back to no attrs when the node cannot be read", () => {
    expect(lenientAttrs(BadgeAttrsSchema, "Passing")).toEqual({});
  });
});
