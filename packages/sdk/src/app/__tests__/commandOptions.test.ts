import type { AnyApp, Manifest } from "@reintersect/sdk/app";
import { describe, expect, it } from "@effect/vitest";
import {
  appObject,
  choice,
  circle,
  createReintersectApp,
  defineCommand,
  defineReference,
  manifestOf,
  member,
  memberOption,
  optional,
} from "@reintersect/sdk/app";
import * as EffectApp from "@reintersect/sdk/effect/app";
import { createTestHost } from "@reintersect/sdk/testing";
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import { type } from "arktype";
import { Effect, Schema } from "effect";
import * as v from "valibot";
import { z } from "zod";

const firstOptions = (manifest: Manifest<AnyApp>) => manifest.commands?.[0]?.options ?? [];

const namesOf = (manifest: Manifest<AnyApp>) => firstOptions(manifest).map(({ name }) => name);

const Build = defineReference("build", {
  patterns: { build: "https://ci.example.com/builds/:id" },
  resolve: ({ params }) => ({ externalId: params.id, title: params.id }),
});

const commandWith = (options: unknown) =>
  defineCommand("run", { description: "Run", options } as never, () => undefined);

const manifestWith = (options: unknown) =>
  manifestOf(
    createReintersectApp({ name: "Options" }).addReference(Build).addCommand(commandWith(options)),
  );

describe("command options as an object schema", () => {
  it("reads ArkType options, labels and pickers, in ArkType's key order", () => {
    const manifest = manifestWith(
      type({
        zeta: type("string").describe("Zeta"),
        "notes?": type("string").describe("Notes"),
        channel: type("'early-access'")
          .configure({ title: "Early" })
          .or(type("'stable'"))
          .describe("Channel"),
        owner: member(type("string")).describe("Owner"),
        team: circle(type({ circleId: "string", name: "string" })).describe("Team"),
        build: appObject("build", type("string")).describe("Build"),
        count: type("number.integer").describe("Count"),
      }),
    );

    expect(namesOf(manifest)).toEqual([
      "build",
      "channel",
      "count",
      "owner",
      "team",
      "zeta",
      "notes",
    ]);
    expect(firstOptions(manifest)).toEqual(
      expect.arrayContaining([
        {
          name: "channel",
          description: "Channel",
          type: "choice",
          required: true,
          choices: expect.arrayContaining([
            { value: "early-access", label: "Early" },
            { value: "stable", label: "Stable" },
          ]),
        },
        { name: "owner", description: "Owner", type: "member", required: true },
        { name: "team", description: "Team", type: "circle", required: true },
        {
          name: "build",
          description: "Build",
          type: "appObject",
          objectKind: "build",
          required: true,
        },
        { name: "count", description: "Count", type: "integer", required: true },
        { name: "notes", description: "Notes", type: "string", required: false },
      ]),
    );
  });

  it("keeps Zod's property order, per-value titles and metadata pickers", () => {
    const manifest = manifestWith(
      z.object({
        zeta: z.string().describe("Zeta"),
        alpha: z.union([z.literal("b").meta({ title: "Bee" }), z.literal("a")]).describe("Alpha"),
        opt: z.boolean().optional().describe("Optional"),
        owner: member(z.string()).describe("Owner"),
        team: circle(z.object({ circleId: z.string(), name: z.string() })).describe("Team"),
        build: appObject("build", z.string()).describe("Build"),
      }),
    );

    expect(namesOf(manifest)).toEqual(["zeta", "alpha", "owner", "team", "build", "opt"]);
    expect(firstOptions(manifest)[1]).toMatchObject({
      type: "choice",
      choices: [
        { value: "b", label: "Bee" },
        { value: "a", label: "A" },
      ],
    });
    expect(firstOptions(manifest).slice(2, 5)).toMatchObject([
      { type: "member" },
      { type: "circle" },
      { type: "appObject", objectKind: "build" },
    ]);
  });

  it("keeps Valibot's property order and reads titles and picker metadata", () => {
    const manifest = manifestWith(
      toStandardJsonSchema(
        v.object({
          zeta: v.pipe(v.string(), v.description("Zeta")),
          alpha: v.pipe(
            v.union([v.pipe(v.literal("b"), v.title("Bee")), v.literal("a")]),
            v.description("Alpha"),
          ),
          owner: v.pipe(v.string(), v.description("Owner"), v.metadata(memberOption)),
        }),
      ),
    );

    expect(firstOptions(manifest)).toEqual([
      { name: "zeta", description: "Zeta", type: "string", required: true },
      {
        name: "alpha",
        description: "Alpha",
        type: "choice",
        required: true,
        choices: [
          { value: "b", label: "Bee" },
          { value: "a", label: "A" },
        ],
      },
      { name: "owner", description: "Owner", type: "member", required: true },
    ]);
    expect(() => member(toStandardJsonSchema(v.string()))).toThrow("v.metadata(memberOption)");
  });

  it("keeps Effect's property order and reads annotations", () => {
    const manifest = EffectApp.manifestOf(
      EffectApp.createReintersectApp({ name: "Deploys" }).addCommand(
        EffectApp.defineCommand(
          "deploy",
          {
            description: "Deploy a service",
            options: Schema.Struct({
              zeta: Schema.String.annotations({ description: "Zeta" }),
              alpha: Schema.Union(
                Schema.Literal("b").annotations({ title: "Bee" }),
                Schema.Literal("a"),
              ).annotations({ description: "Alpha" }),
              owner: Schema.String.annotations({ description: "Owner", jsonSchema: memberOption }),
              team: Schema.optional(EffectApp.circle({ description: "Team" })),
            }),
          },
          () => Effect.void,
        ),
      ),
    );

    expect(firstOptions(manifest)).toEqual([
      { name: "zeta", description: "Zeta", type: "string", required: true },
      {
        name: "alpha",
        description: "Alpha",
        type: "choice",
        required: true,
        choices: [
          { value: "b", label: "Bee" },
          { value: "a", label: "A" },
        ],
      },
      { name: "owner", description: "Owner", type: "member", required: true },
      { name: "team", description: "Team", type: "circle", required: false },
    ]);
  });

  it("still accepts a record of schemas, in the order it's written", () => {
    const manifest = manifestWith({
      build: appObject("build", type("string").describe("The build")),
      owner: member(type({ memberId: "string", name: "string" }).describe("Who owns it")),
      team: optional(circle(type("string").describe("The team's circle"))),
      when: optional(choice({ now: "Right now", later: "Later today" }, { description: "When" })),
    });

    expect(firstOptions(manifest)).toEqual([
      {
        name: "build",
        description: "The build",
        type: "appObject",
        objectKind: "build",
        required: true,
      },
      { name: "owner", description: "Who owns it", type: "member", required: true },
      { name: "team", description: "The team's circle", type: "circle", required: false },
      {
        name: "when",
        description: "When",
        type: "choice",
        required: false,
        choices: [
          { value: "now", label: "Right now" },
          { value: "later", label: "Later today" },
        ],
      },
    ]);
  });

  it("refuses shapes that can't be options and names the option", () => {
    expect(() => commandWith(type({ where: type({ city: "string" }).describe("Where") }))).toThrow(
      'Command "run" option "where"',
    );
    expect(() => commandWith(type({ tags: type("string[]").describe("Tags") }))).toThrow(
      'option "tags"',
    );
    expect(() =>
      commandWith(z.object({ id: z.union([z.string(), z.number()]).describe("Id") })),
    ).toThrow('option "id"');
    expect(() => commandWith(type({ title: "string" }))).toThrow(
      'Command "run" option "title" needs a description.',
    );
    expect(() => commandWith({ title: { type: "string" } })).toThrow("Standard Schema");
  });

  it("delivers picker IDs to string schemas and picker values to object schemas", async () => {
    const app = createReintersectApp({ name: "Assign" }).addCommand(
      defineCommand(
        "assign",
        {
          description: "Assign work",
          options: z.object({
            owner: member(z.string()).describe("Owner"),
            team: circle(z.object({ circleId: z.string(), name: z.string() })).describe("Team"),
          }),
        },
        ({ options }) => ({ notice: `${options.owner} in ${options.team.name}` }),
      ),
    );
    const outcome = await createTestHost(app).runCommand("assign", {
      owner: { kind: "member", memberId: "member_ada", name: "Ada" },
      team: { kind: "circle", circleId: "circle_1", name: "Launches" },
    });

    expect(outcome).toMatchObject({ notice: { text: "member_ada in Launches" } });
  });

  it("validates option values through the schema before the handler runs", async () => {
    const app = createReintersectApp({ name: "Counter" }).addCommand(
      defineCommand(
        "count",
        {
          description: "Count up",
          options: type({ by: type("number.integer > 0").describe("Step") }),
        },
        ({ options }) => ({ notice: `Counted by ${options.by}` }),
      ),
    );
    const host = createTestHost(app);

    expect(await host.runCommand("count", { by: 2 })).toMatchObject({
      status: "answered",
      notice: { text: "Counted by 2" },
    });
    await expect(host.runCommand("count", { by: -1 })).rejects.toMatchObject({
      _tag: "ReintersectTestDeliveryError",
      status: 422,
      code: "invalid_options",
    });
  });
});
