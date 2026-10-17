import { describe, expect, it } from "@effect/vitest";
import {
  appObject,
  choice,
  createReintersectApp,
  defineAction,
  defineBlock,
  defineCommand,
  defineEvent,
  defineReference,
  manifestOf,
  optional,
  secret,
} from "@reintersect/sdk/app";
import { type } from "arktype";
import { z } from "zod";
import { app } from "./deliveryApp";

describe("manifestOf", () => {
  it("derives scopes, env, blocks, references, commands, message actions and events from the pieces", () => {
    const manifest = manifestOf(app);

    expect(manifest).toMatchObject({
      schemaVersion: 1,
      name: "Tickets",
      slug: "tickets",
      hosting: "reintersect",
      scopes: ["conversations:read"],
      egressHosts: [],
      domains: [],
      env: [{ key: "API_TOKEN", secret: true, required: true }],
      events: ["app.installed"],
      messageActions: [
        { id: "create-ticket", label: "Create ticket" },
        { id: "thanks", label: "Thanks" },
        { id: "noted", label: "Note" },
        { id: "plain", label: "Plain" },
        { id: "orphan", label: "Orphan" },
        { id: "silent", label: "Silent" },
        { id: "later", label: "Later" },
        { id: "summarize", label: "Summarize", context: "conversation" },
      ],
      commands: [
        {
          name: "deploy",
          description: "Deploy a service",
          options: [
            { name: "service", description: "Service", type: "string", required: true },
            {
              name: "env",
              description: "Environment",
              type: "choice",
              required: true,
              choices: [
                { value: "prod", label: "Production" },
                { value: "staging", label: "Staging" },
              ],
            },
          ],
        },
      ],
      references: [
        {
          kind: "issue",
          title: "issue",
          patterns: [{ id: "issue", pattern: "https://tickets.example.com/:id" }],
          searchable: true,
          hasBlock: true,
        },
      ],
    });
    expect(manifest.installConfig).toMatchObject({
      type: "object",
      properties: { team: { type: "string" } },
    });
    expect(manifest.blocks[0]).toMatchObject({
      type: "ticket",
      title: "ticket",
      insertable: true,
      reopenable: false,
      inputs: { vote: { kind: "choice", values: ["yes", "no"] } },
      sections: [],
      props: { type: "object", required: ["title"] },
      actions: [
        {
          name: "close",
          args: { type: "object", required: ["reason"] },
          hints: { readOnly: false, destructive: false, idempotent: false },
          scopes: [],
          agent: true,
        },
        { name: "search", hints: { readOnly: true } },
        { name: "explode" },
        { name: "loud" },
      ],
    });
  });

  it("lists required command options first and omits commands when there are none", () => {
    const ship = defineCommand(
      "ship",
      {
        description: "Ship a build",
        scopes: ["blocks:write"],
        options: {
          note: optional(type("string").describe("Note")),
          build: appObject("build", type({ id: "string", title: "string" }).describe("Build")),
          force: optional(type("boolean").describe("Skip checks")),
        },
      },
      () => undefined,
    );
    const build = defineReference("build", {
      patterns: { build: "https://ci.example.com/builds/:id" },
      resolve: ({ params }) => ({ externalId: params.id, title: params.id }),
    });
    const base = createReintersectApp({ name: "Ships" }).addReference(build);
    const manifest = manifestOf(base.addCommand(ship));

    expect(manifest.scopes).toEqual(["blocks:write"]);
    expect(manifest.commands?.[0]?.options.map(({ name, required }) => [name, required])).toEqual([
      ["build", true],
      ["note", false],
      ["force", false],
    ]);
    expect(manifest.commands?.[0]?.options[0]).toMatchObject({ objectKind: "build" });
    expect(manifestOf(base).commands).toBeUndefined();
    expect(() =>
      manifestOf(base.addCommand(defineCommand("Bad", { description: "x" }, () => undefined))),
    ).toThrow("command name");
  });

  it("marks env with defaults as optional and accepts arktype schemas", () => {
    const manifest = manifestOf(
      createReintersectApp({
        name: "Env App",
        slug: "env-app",
        hosting: "self",
        endpoint: "https://example.com/reintersect",
        env: {
          TOKEN: secret(),
          REGION: z.string().default("iad1"),
          LIMIT: type("string.numeric.parse"),
        },
      }),
    );

    expect(manifest).toMatchObject({
      slug: "env-app",
      hosting: "self",
      endpoint: { url: "https://example.com/reintersect" },
      env: [
        { key: "TOKEN", secret: true, required: true },
        { key: "REGION", secret: false, required: false },
        { key: "LIMIT", secret: false, required: true },
      ],
    });
  });

  it("emits action descriptions, anonymous inputs and staleAfter only when declared", () => {
    const release = (staleAfter?: number) =>
      createReintersectApp({ name: "Releases" }).addBlock(
        defineBlock({
          type: "release",
          props: z.object({ service: z.string() }),
          state: z.object({}),
          initialState: {},
          ...(staleAfter === undefined ? {} : { staleAfter }),
          inputs: {
            verdict: choice(["go", "nogo"], { anonymous: true }),
            owner: choice(["me", "you"], { multiple: true }),
          },
          actions: {
            ship: defineAction(
              "ship",
              { description: "Ship the release to production.", destructive: true },
              () => undefined,
            ),
            refresh: defineAction("refresh", { readOnly: true }, () => undefined),
          },
        }).render((props) => props.service),
      );

    const [block] = manifestOf(release(300)).blocks;
    const [plain] = manifestOf(release()).blocks;

    expect(block).toMatchObject({
      staleAfter: 300,
      inputs: {
        verdict: { kind: "choice", values: ["go", "nogo"], anonymous: true },
        owner: { kind: "choice", values: ["me", "you"], multiple: true },
      },
      actions: [
        { name: "ship", description: "Ship the release to production." },
        { name: "refresh" },
      ],
    });
    expect(block?.inputs.owner).not.toHaveProperty("anonymous");
    expect(block?.actions[1]).not.toHaveProperty("description");
    expect(plain).not.toHaveProperty("staleAfter");
    expect(() => manifestOf(release(30))).toThrow(TypeError);
    expect(() => manifestOf(release(31 * 24 * 60 * 60))).toThrow(TypeError);
  });

  it("leaves the icon file out until reintersect deploy uploads it", () => {
    const iconic = createReintersectApp({ name: "Iconic", icon: "./icon.png" });

    expect(iconic["~spec"].options.iconFile).toBe("./icon.png");
    expect(manifestOf(iconic)).not.toHaveProperty("icon");
  });

  it("asks for conversations:read when the app listens for reference events", () => {
    const manifest = manifestOf(
      createReintersectApp({ name: "Linker" })
        .addEvent(defineEvent("reference.created", () => undefined))
        .addEvent(defineEvent("reference.removed", () => undefined)),
    );

    expect(manifest.scopes).toStrictEqual(["conversations:read"]);
    expect(manifest.events).toStrictEqual(["reference.created", "reference.removed"]);
  });

  it("asks for conversations:read when the app listens for chat structure events", () => {
    const manifest = manifestOf(
      createReintersectApp({ name: "Tracker" })
        .addEvent(defineEvent("message.filed", () => undefined))
        .addEvent(defineEvent("conversation.updated", () => undefined))
        .addEvent(defineEvent("conversation.agreed", () => undefined)),
    );

    expect(manifest.scopes).toStrictEqual(["conversations:read"]);
    expect(manifest.events).toStrictEqual([
      "conversation.agreed",
      "conversation.updated",
      "message.filed",
    ]);
  });

  it("throws a TypeError when the manifest breaks the shared rules", () => {
    expect(() =>
      manifestOf(createReintersectApp({ name: "Hosts", egress: ["*.vercel.app"] })),
    ).toThrow(/public suffix/);
  });
});
