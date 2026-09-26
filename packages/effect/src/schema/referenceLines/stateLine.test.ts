import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { ExternalReferenceDetails } from "#schema/externalReferences/index";
import { stateLineOf } from "./stateLine";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("./fixtures", import.meta.url));

const StateLineFixture = Schema.Struct({
  now: Schema.Date,
  details: ExternalReferenceDetails,
  expected: Schema.NullOr(
    Schema.Struct({
      text: Schema.String,
      tone: Schema.Literal("neutral", "progress", "success", "failure", "warning"),
      live: Schema.Boolean,
      since: Schema.NullOr(Schema.String),
    }),
  ),
});

const fixtures = readdirSync(FIXTURES_DIRECTORY)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => ({
    name,
    fixture: Schema.decodeUnknownSync(StateLineFixture)(
      JSON.parse(readFileSync(`${FIXTURES_DIRECTORY}/${name}`, "utf8")),
    ),
  }));

describe("stateLineOf", () => {
  it("replays at least 24 fixtures", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(24);
  });

  it.each(fixtures)("$name", ({ fixture }) => {
    const line = stateLineOf(fixture.details, fixture.now);

    expect(line === null ? null : { ...line, since: line.since?.toISOString() ?? null }).toEqual(
      fixture.expected,
    );
  });

  it("never writes three dots or dashes", () => {
    const texts = fixtures.flatMap(({ fixture }) =>
      fixture.expected === null ? [] : [fixture.expected.text],
    );

    expect(texts.filter((text) => /\.\.\.|[–—]|\.$/.test(text))).toEqual([]);
  });
});
