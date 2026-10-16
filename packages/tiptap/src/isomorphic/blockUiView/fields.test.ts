import type { BlockUiNode } from "#isomorphic/blockUi/index.ts";
import { describe, expect, it } from "vitest";
import { blockUiSchema } from "#isomorphic/blockUi/index.ts";
import { fieldDefaults, formFields, isBlankValue, missingFields } from "./fields.ts";

const form: BlockUiNode = {
  type: "uiForm",
  attrs: { action: { ref: "a0" } },
  content: [
    { type: "uiTextInput", attrs: { input: "reason", label: "Reason", required: true } },
    {
      type: "uiStack",
      content: [
        {
          type: "uiDateTimePicker",
          attrs: { input: "deadline", label: "Deadline", required: true, value: "2026-10-12" },
        },
        {
          type: "uiToggle",
          attrs: { input: "notify", label: "Notify", scope: "shared", value: true },
        },
      ],
    },
    {
      type: "uiChoiceGroup",
      attrs: {
        input: "owners",
        label: "Owners",
        appearance: "chips",
        scope: "shared",
        results: "none",
        multiple: true,
      },
      content: [{ type: "uiChoice", attrs: { value: "ada", label: "Ada" } }],
    },
    {
      type: "uiActions",
      content: [{ type: "uiButton", attrs: { buttonType: "submit", label: "Save" } }],
    },
  ],
};

describe("formFields", () => {
  it("collects every nested field with its kind, requirement and rendered value", () => {
    expect(formFields(form)).toEqual([
      { name: "reason", kind: "text", required: true, initial: "" },
      { name: "deadline", kind: "date", required: true, initial: "2026-10-12" },
      { name: "notify", kind: "toggle", required: false, initial: true },
      { name: "owners", kind: "choice", required: false, initial: [] },
    ]);
    expect(fieldDefaults(formFields(form))).toEqual({
      reason: "",
      deadline: "2026-10-12",
      notify: true,
      owners: [],
    });
  });

  it("reads ProseMirror nodes through their JSON with the same result", () => {
    expect(formFields(blockUiSchema().nodeFromJSON(form).toJSON())).toEqual(formFields(form));
  });

  it("reports blank required fields with the matching message", () => {
    const values: { readonly [name: string]: string | null } = { reason: "  ", deadline: null };

    expect(missingFields(formFields(form), (field) => values[field.name])).toEqual({
      reason: "Fill in this field.",
      deadline: "Pick a date.",
    });
  });
});

describe("isBlankValue", () => {
  it("treats empty text, nothing and no choices as blank", () => {
    expect(isBlankValue("")).toBe(true);
    expect(isBlankValue(" ")).toBe(true);
    expect(isBlankValue(null)).toBe(true);
    expect(isBlankValue(undefined)).toBe(true);
    expect(isBlankValue([])).toBe(true);
    expect(isBlankValue(false)).toBe(false);
    expect(isBlankValue("ok")).toBe(false);
  });
});
