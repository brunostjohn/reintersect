import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  fixturePropsOf,
  jsonSchemaScopeOf,
  propertyNode,
  readableJsonSchema,
} from "./integrationJsonSchema";

const EFFECT_SCHEMA = {
  $defs: {
    Question: { type: "string", title: "Question", examples: ["Ship the beta?"] },
    Deadline: { type: "integer", default: 3 },
    Options: {
      type: "object",
      properties: { strict: { type: "boolean", default: true } },
      required: ["strict"],
    },
  },
  type: "object",
  properties: {
    question: { $ref: "#/$defs/Question" },
    deadline: { $ref: "#/$defs/Deadline", description: "Days left" },
    options: { $ref: "#/$defs/Options" },
    note: { type: "string" },
  },
  required: ["question", "deadline"],
};

const BOMB_LEVELS = 10;

const BOMB_FAN_OUT = 10;

const levelName = (level: number) => `Level${level}`;

const EXPANSION_BOMB = {
  $defs: Object.fromEntries(
    Array.makeBy(BOMB_LEVELS, (level) => [
      levelName(level),
      {
        type: "object",
        properties: Object.fromEntries(
          Array.makeBy(BOMB_FAN_OUT, (index) => [
            `field${index}`,
            { $ref: `#/$defs/${levelName(level + 1)}` },
          ]),
        ),
      },
    ]),
  ),
  type: "object",
  properties: { root: { $ref: `#/$defs/${levelName(0)}` } },
};

describe("fixturePropsOf", () => {
  it("fills props from defaults and examples behind local $refs", () => {
    expect(fixturePropsOf(EFFECT_SCHEMA)).toEqual({
      props: { question: "Ship the beta?", deadline: 3, options: { strict: true } },
      complete: true,
    });
  });

  it("reports an incomplete fixture when a required prop has no sample", () => {
    expect(
      fixturePropsOf({
        type: "object",
        properties: { question: { type: "string" }, tone: { type: "string", default: "info" } },
        required: ["question"],
      }),
    ).toEqual({ props: { tone: "info" }, complete: false });
  });

  it("prefers a whole-object example on the root schema", () => {
    expect(
      fixturePropsOf({
        type: "object",
        examples: [{ question: "Launch?" }],
        properties: { question: { type: "string" } },
        required: ["question"],
      }),
    ).toEqual({ props: { question: "Launch?" }, complete: true });
  });

  it("treats self-referencing definitions as unreadable instead of looping", () => {
    const schema = {
      definitions: { Loop: { $ref: "#/definitions/Loop" } },
      type: "object",
      properties: { loop: { $ref: "#/definitions/Loop" } },
    };

    expect(fixturePropsOf(schema)).toEqual({ props: {}, complete: false });
  });

  it("gives up on an expansion bomb before resolving it", () => {
    expect(fixturePropsOf(EXPANSION_BOMB)).toEqual({ props: {}, complete: false });
  });
});

describe("readableJsonSchema", () => {
  it("keeps a schema inside the budget and drops one that expands past it", () => {
    expect(readableJsonSchema(EFFECT_SCHEMA)).toEqual(Option.some(EFFECT_SCHEMA));
    expect(readableJsonSchema(EXPANSION_BOMB)).toEqual(Option.none());
  });
});

describe("propertyNode", () => {
  it("keeps sibling keywords next to a $ref and unwraps nullable unions", () => {
    const scope = jsonSchemaScopeOf(EFFECT_SCHEMA);

    expect(propertyNode(scope, EFFECT_SCHEMA.properties.deadline)).toMatchObject({
      type: "integer",
      default: 3,
      description: "Days left",
    });
    expect(
      propertyNode(scope, { anyOf: [{ $ref: "#/$defs/Question" }, { type: "null" }] }),
    ).toMatchObject({ type: "string", title: "Question" });
  });
});
