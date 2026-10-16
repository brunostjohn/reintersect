import { Either } from "effect";
import { describe, expect, it } from "vitest";
import { initialPropsValues, propsFormOf, propsFromValues } from "./integrationPropsForm";

const SCHEMA = {
  $defs: {
    Tone: {
      anyOf: [
        { const: "info", title: "Info" },
        { const: "danger", title: "Danger" },
      ],
    },
  },
  type: "object",
  properties: {
    question: { type: "string", title: "Question" },
    days: { type: "integer", title: "Days" },
    tone: { $ref: "#/$defs/Tone" },
    urgent: { type: "boolean", default: false },
    notes: { type: "string", maxLength: 2000 },
  },
  required: ["question", "tone"],
};

const SETTINGS = {
  $defs: {
    Team: { type: "string", title: "Team", description: "The team this workspace maps to" },
    Token: { type: "string", title: "API token", writeOnly: true },
    Stage: { type: "string", title: "Stage", enum: ["staging", "production"] },
  },
  type: "object",
  properties: {
    team: { $ref: "#/$defs/Team" },
    apiKey: { type: "string", writeOnly: true },
    password: { type: "string", format: "password" },
    token: { $ref: "#/$defs/Token" },
    stage: { $ref: "#/$defs/Stage", default: "staging" },
    region: { anyOf: [{ const: "eu", title: "Europe" }, { const: "us" }, { type: "null" }] },
    retries: { type: "integer", default: 3 },
    ratio: { type: "number" },
    notify: { type: "boolean", default: true },
    label: { anyOf: [{ type: "string" }, { type: "null" }], title: "Label" },
    tags: { type: "array", items: { type: "string" } },
    anything: {},
    either: { type: ["string", "number"] },
  },
  required: ["team", "ratio", "tags"],
};

const settings = propsFormOf(SETTINGS);

const fieldOf = (key: string) => settings.fields.find((field) => field.key === key);

describe("propsFormOf", () => {
  it("builds fields through $refs and marks the form as needing input", () => {
    const form = propsFormOf(SCHEMA);

    expect(form.supported).toBe(true);
    expect(form.needsInput).toBe(true);
    expect(form.fields.map(({ key, kind }) => [key, kind])).toEqual([
      ["question", "text"],
      ["days", "number"],
      ["tone", "choice"],
      ["urgent", "boolean"],
      ["notes", "text"],
    ]);
    expect(form.fields.find(({ key }) => key === "notes")).toMatchObject({ multiline: true });
  });

  it("keeps the schema's property order and required flags", () => {
    expect(settings.fields.map(({ key }) => key)).toEqual([
      "team",
      "apiKey",
      "password",
      "token",
      "stage",
      "region",
      "retries",
      "ratio",
      "notify",
      "label",
    ]);
    expect(settings.fields.filter(({ required }) => required).map(({ key }) => key)).toEqual([
      "team",
      "ratio",
    ]);
  });

  it("labels fields from $ref titles and falls back to the key", () => {
    expect(fieldOf("team")).toMatchObject({
      kind: "text",
      label: "Team",
      description: "The team this workspace maps to",
    });
    expect(fieldOf("apiKey")).toMatchObject({ label: "apiKey", description: undefined });
  });

  it("masks writeOnly and password strings, including behind a $ref, and never prefills them", () => {
    expect(fieldOf("apiKey")).toMatchObject({ kind: "secret", saved: false });
    expect(fieldOf("password")).toMatchObject({ kind: "secret" });
    expect(fieldOf("token")).toMatchObject({ kind: "secret", label: "API token" });
    expect(
      propsFormOf({
        type: "object",
        properties: { key: { type: "string", writeOnly: true, default: "leaked" } },
      }).fields,
    ).toMatchObject([{ kind: "secret" }]);
    expect(initialPropsValues(settings)).toMatchObject({ apiKey: "", password: "", token: "" });
  });

  it("marks configured secrets as saved", () => {
    const saved = propsFormOf(SETTINGS, { savedKeys: ["apiKey", "team"] });

    expect(saved.fields.find(({ key }) => key === "apiKey")).toMatchObject({ saved: true });
    expect(saved.fields.find(({ key }) => key === "team")).not.toHaveProperty("saved");
  });

  it("turns enums, $ref'd enums and const unions with null branches into choices", () => {
    expect(fieldOf("stage")).toMatchObject({
      kind: "choice",
      label: "Stage",
      choices: [
        { label: "staging", value: "staging" },
        { label: "production", value: "production" },
      ],
      initial: JSON.stringify("staging"),
    });
    expect(fieldOf("region")).toMatchObject({
      kind: "choice",
      choices: [
        { label: "Europe", value: "eu" },
        { label: "us", value: "us" },
      ],
      initial: undefined,
    });
  });

  it("maps numbers, integers, booleans and nullable unions", () => {
    expect(fieldOf("retries")).toMatchObject({ kind: "number", integer: true, initial: "3" });
    expect(fieldOf("ratio")).toMatchObject({ kind: "number", integer: false, initial: "" });
    expect(fieldOf("notify")).toMatchObject({ kind: "boolean", initial: true });
    expect(fieldOf("label")).toMatchObject({ kind: "text", label: "Label" });
  });

  it("lists shapes the form can't edit separately", () => {
    expect(settings.unsupported).toEqual([
      { key: "tags", label: "tags", description: undefined, required: true, kind: "unsupported" },
      {
        key: "anything",
        label: "anything",
        description: undefined,
        required: false,
        kind: "unsupported",
      },
      {
        key: "either",
        label: "either",
        description: undefined,
        required: false,
        kind: "unsupported",
      },
    ]);
    expect(settings.supported).toBe(false);
  });

  it("skips the form when every required field has a default", () => {
    const form = propsFormOf({
      type: "object",
      properties: { tone: { type: "string", enum: ["info", "danger"], default: "info" } },
      required: ["tone"],
    });

    expect(form.needsInput).toBe(false);
    expect(propsFromValues(form, initialPropsValues(form))).toEqual(Either.right({ tone: "info" }));
  });

  it("reads a schema the JSON Schema budget rejects as unreadable, with no fields", () => {
    const form = propsFormOf({
      $defs: { Step: { type: "object", properties: { next: { $ref: "#/$defs/Step" } } } },
      type: "object",
      properties: { first: { $ref: "#/$defs/Step" } },
    });

    expect(form).toEqual({
      fields: [],
      unsupported: [],
      readable: false,
      supported: false,
      needsInput: false,
    });
    expect(propsFormOf(SCHEMA).readable).toBe(true);
  });

  it("hides block types whose required props have no form control", () => {
    expect(
      propsFormOf({
        type: "object",
        properties: { items: { type: "array" } },
        required: ["items"],
      }).supported,
    ).toBe(false);
  });
});

describe("propsFromValues", () => {
  it("converts drafts to typed props and reports missing or invalid fields", () => {
    const form = propsFormOf(SCHEMA);
    const tone = form.fields.find(({ key }) => key === "tone");
    const danger = tone?.kind === "choice" ? tone.choices[1]?.id : undefined;

    expect(propsFromValues(form, { question: " ", days: "1.5" })).toEqual(
      Either.left({ question: "required", days: "number", tone: "required" }),
    );
    expect(
      propsFromValues(form, { question: "Ship?", days: "4", tone: danger ?? "", urgent: true }),
    ).toEqual(Either.right({ question: "Ship?", days: 4, tone: "danger", urgent: true }));
  });

  it("reports required fields the form can't edit", () => {
    expect(
      propsFromValues(settings, {
        ...initialPropsValues(settings),
        team: "core",
        ratio: "0.5",
      }),
    ).toEqual(Either.left({ tags: "required" }));
  });

  it("builds values from the draft, trimming text and dropping blanks", () => {
    const editable = { ...settings, unsupported: [] };
    const region = fieldOf("region");
    const eu = region?.kind === "choice" ? region.choices[0]?.id : undefined;

    expect(
      propsFromValues(editable, {
        ...initialPropsValues(editable),
        team: "  core  ",
        apiKey: "",
        token: " tok_123 ",
        ratio: "0.5",
        region: eu ?? "",
        notify: false,
      }),
    ).toEqual(
      Either.right({
        team: "core",
        token: "tok_123",
        stage: "staging",
        region: "eu",
        retries: 3,
        ratio: 0.5,
        notify: false,
      }),
    );
  });

  it("asks for a required secret unless one is already saved, and keeps a saved one when blank", () => {
    const schema = {
      type: "object",
      properties: { token: { type: "string", writeOnly: true } },
      required: ["token"],
    };
    const fresh = propsFormOf(schema);
    const saved = propsFormOf(schema, { savedKeys: ["token"] });

    expect(fresh.needsInput).toBe(true);
    expect(propsFromValues(fresh, initialPropsValues(fresh))).toEqual(
      Either.left({ token: "required" }),
    );
    expect(saved.needsInput).toBe(false);
    expect(propsFromValues(saved, initialPropsValues(saved))).toEqual(Either.right({}));
    expect(propsFromValues(saved, { token: "tok_new" })).toEqual(
      Either.right({ token: "tok_new" }),
    );
  });
});
