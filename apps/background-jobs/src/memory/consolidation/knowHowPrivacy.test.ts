import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import {
  activeMemberNames,
  knowHowPayload,
  knowHowRejection,
  withoutMemberNames,
} from "#memory/consolidation/knowHowPrivacy";

const ORGANIZATION_ID = "knowhow-organization";

const NAMES = ["Bruno St John", "bruno-st-john", "St John", "Bruno"];

const memberRows = [
  {
    slug: "bruno-st-john",
    user: { name: "Bruno St John", firstName: "Bruno", lastName: "St John" },
  },
  { slug: null, user: { name: "Ana Ferreira", firstName: "Ana", lastName: null } },
];

const prismaLayer = (rows: ReadonlyArray<unknown>) =>
  Layer.succeed(PrismaService, {
    member: { findMany: vi.fn(() => Effect.succeed(rows)) },
  } as never);

describe("activeMemberNames", () => {
  it.effect("collects every way a member is named, longest first", () =>
    Effect.gen(function* () {
      const names = yield* activeMemberNames(ORGANIZATION_ID);

      expect(names).toStrictEqual([
        "Bruno St John",
        "bruno-st-john",
        "Ana Ferreira",
        "St John",
        "Bruno",
        "Ana",
      ]);
    }).pipe(Effect.provide(prismaLayer(memberRows))),
  );
});

describe("withoutMemberNames", () => {
  it("replaces a member name whatever its case", () => {
    expect(
      withoutMemberNames({
        names: NAMES,
        text: "BRUNO and bruno-st-john both deploy the billing service.",
      }),
    ).toBe("a teammate and a teammate both deploy the billing service.");
  });

  it("leaves a longer word that merely starts with a name alone", () => {
    expect(withoutMemberNames({ names: NAMES, text: "Brunotti runs the pipeline." })).toBe(
      "Brunotti runs the pipeline.",
    );
  });
});

describe("knowHowPayload", () => {
  const payload = knowHowPayload({
    names: NAMES,
    previous: "Bruno keeps the release checklist.",
    statements: ["Bruno St John owns billing.", "The team deploys on Fridays."],
  });

  it("sends the model the previous narrative and the statements and nothing else", () => {
    expect(Object.keys(payload)).toStrictEqual(["previous", "statements"]);
  });

  it("replaces every member name before the statements leave the worker", () => {
    expect(payload.previous).toBe("a teammate keeps the release checklist.");
    expect(payload.statements).toStrictEqual([
      "a teammate owns billing.",
      "The team deploys on Fridays.",
    ]);
  });
});

describe("knowHowRejection", () => {
  it("rejects an empty narrative", () => {
    expect(knowHowRejection({ names: NAMES, narrative: "   " })).toStrictEqual(
      Option.some("empty"),
    );
  });

  it("rejects a narrative that names a member", () => {
    expect(
      knowHowRejection({ names: NAMES, narrative: "St John owns the billing service." }),
    ).toStrictEqual(Option.some("member_name"));
  });

  it("rejects a narrative that carries a secret shape", () => {
    expect(
      knowHowRejection({ names: NAMES, narrative: 'The deploy needs API_TOKEN = "abcd1234".' }),
    ).toStrictEqual(Option.some("secret_shape"));
  });

  it("accepts an impersonal narrative", () => {
    expect(
      knowHowRejection({
        names: NAMES,
        narrative: "The team deploys the billing service from the release branch.",
      }),
    ).toStrictEqual(Option.none());
  });
});
