import { describe, expect, it } from "@effect/vitest";
import {
  createReintersectApp,
  defineAction,
  defineBlock,
  manifestOf,
} from "@reintersect/sdk/effect/app";
import { Schema } from "effect";
import { decodingSchema, normalizingSchema } from "#effect/schema";
import { app } from "./fixtures";

const LaunchState = Schema.Struct({
  status: Schema.Literal("open", "shipped"),
  shippedAt: Schema.optional(Schema.DateFromString),
});

describe("Effect app definitions", () => {
  it("derives the manifest from Effect Schema pieces", () => {
    const manifest = manifestOf(app);
    const launch = manifest.blocks.find(({ type }) => type === "launch");

    expect(manifest).toMatchObject({
      name: "Launches",
      slug: "launches",
      env: [
        { key: "API_TOKEN", secret: true, required: true },
        { key: "RETRIES", secret: false, required: true },
      ],
      events: ["app.installed"],
      messageActions: [{ id: "announce", label: "Announce" }],
      references: [{ kind: "release", searchable: true, hasBlock: true }],
    });
    expect(manifest.installConfig).toMatchObject({
      type: "object",
      properties: { team: { type: "string" } },
    });
    expect(launch).toMatchObject({
      title: "Launch",
      insertable: true,
      staleAfter: 300,
      inputs: { verdict: { kind: "choice", values: ["go", "nogo"], anonymous: true } },
      props: { type: "object", required: ["title"] },
      state: {
        type: "object",
        properties: { shippedAt: { $ref: "#/$defs/DateFromString" } },
        $defs: { DateFromString: { type: "string" } },
      },
      actions: [
        {
          name: "promote",
          description: "Promote the release",
          hints: { destructive: true, readOnly: false, idempotent: false },
          args: { properties: { environment: { enum: ["staging", "production"] } } },
        },
      ],
    });
  });

  it("rejects definitions that cannot hold their own initial state or env", () => {
    expect(() =>
      defineBlock({
        type: "broken",
        props: Schema.Struct({}),
        state: LaunchState,
        initialState: { status: "closed" } as never,
      }),
    ).toThrow('Block "broken" state does not match its schema');
    expect(() => createReintersectApp({ name: "Broken", env: { PORT: 8080 } as never })).toThrow(
      'App "Broken" env.PORT must be secret() or an Effect Schema.',
    );
    expect(() => defineAction("broken", {}, undefined as never)).toThrow(
      'Action "broken" needs a handler.',
    );
  });

  it("decodes wire values and normalizes stored state through the Standard Schema adapter", () => {
    const decoding = decodingSchema(LaunchState)["~standard"];
    const normalizing = normalizingSchema(LaunchState)["~standard"];
    const wire = { status: "shipped", shippedAt: "2026-10-04T10:00:00.000Z" };

    expect(decoding.validate(wire)).toEqual({
      value: { status: "shipped", shippedAt: new Date("2026-10-04T10:00:00.000Z") },
    });
    expect(normalizing.validate({ ...wire, extra: true })).toEqual({ value: wire });
    expect(normalizing.validate({ status: "closed" })).toMatchObject({
      issues: [{ path: ["status"] }, { path: ["status"] }],
    });
    expect(decoding.jsonSchema.input({ target: "draft-2020-12" })).toMatchObject({
      properties: { shippedAt: { $ref: "#/$defs/DateFromString" } },
    });
  });
});
