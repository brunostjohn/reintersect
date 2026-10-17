import type { Equal, Expect } from "./expect";
import {
  choice,
  createReintersectApp,
  defineAction,
  defineBlock,
  defineCommand,
  defineEvent,
  defineMessageAction,
  defineReference,
  manifestOf,
  member,
  optional,
  secret,
} from "@reintersect/sdk/app";
import { Block, Paragraph, Text } from "@reintersect/sdk/components";
import { type } from "arktype";
import { z } from "zod";
import { Deployment, DeploymentCard, GoNoGo, Poll, teamConfig, vercelEnv } from "./fixtures";

export const OnDecision = defineEvent(
  "decision.published",
  { scopes: ["replies:write", "blocks:write"], blocks: { GoNoGo }, config: teamConfig },
  async ({ decision, reintersect, config }) => {
    await reintersect.replies.create({
      conversationId: decision.id,
      content: <Text>Published for {config.team}</Text>,
    });
    await reintersect.blocks.update(GoNoGo, "blk_1", { state: { status: "shipped" } });
    // @ts-expect-error notifications.send needs notifications:write, which this piece did not declare
    await reintersect.notifications.send({ memberId: "m_1", text: decision.title });
    // @ts-expect-error Poll is not in this piece's blocks
    await reintersect.blocks.update(Poll, "blk_2", { state: { status: "open" } });
  },
);

export const OnRecap = defineEvent("call.recapReady", async ({ call, reintersect }) => {
  void call.recap;
  // @ts-expect-error replies.create needs replies:write
  await reintersect.replies.create({ conversationId: call.id, content: <Text>{call.recap}</Text> });
});

defineEvent(
  "decision.published",
  // @ts-expect-error unknown scope names are rejected
  { scopes: ["replies:wrte"] },
  async () => undefined,
);

// @ts-expect-error unknown event names are rejected
defineEvent("decision.publish", async () => undefined);

export const StartGoNoGo = defineMessageAction(
  "start-go-no-go",
  { label: "Start a go/no-go" },
  async ({ message }) => ({ visibility: "public", block: GoNoGo.insert({ title: message.text }) }),
);

defineMessageAction("typo-props", { label: "x" }, async ({ message }) => ({
  visibility: "public",
  // @ts-expect-error insert props are checked against the block's props schema
  block: GoNoGo.insert({ titel: message.text }),
}));

// @ts-expect-error content and blocks need a visibility
defineMessageAction("no-visibility", { label: "x" }, async () => ({
  content: <Paragraph>Logged</Paragraph>,
}));

export const Confirm = defineMessageAction("confirm", { label: "Confirm" }, () => ({
  notice: { tone: "success", text: "Logged" },
}));

defineMessageAction("message-level", { label: "x" }, ({ context, message }) => {
  const conversationId: string | null = message.conversationId;
  // @ts-expect-error a message-level action receives no thread
  void context.thread;
  void conversationId;
});

defineMessageAction("thread-level", { label: "x", context: "thread" }, ({ context }) => {
  const count: number = context.level === "thread" ? context.thread.length : 1;
  // @ts-expect-error a thread-level action never receives the conversation
  void (context.level === "conversation");
  void count;
});

export const Summarize = defineMessageAction(
  "summarize",
  { label: "Summarize", context: "conversation" },
  ({ context, surface }) => {
    const title = context.level === "conversation" ? context.conversation?.title : undefined;
    const dm: boolean = surface.kind === "dm";

    return {
      visibility: "private",
      content: <Paragraph>{title ?? (dm ? "DM" : "Chat")}</Paragraph>,
    };
  },
);

// @ts-expect-error unknown context levels are rejected
defineMessageAction("circle-level", { label: "x", context: "circle" }, () => undefined);

export const JsxReply = defineMessageAction(
  "jsx-reply",
  { label: "Reply with a go/no-go", blocks: { GoNoGo } },
  async ({ message }) => ({ visibility: "public", block: <GoNoGo title={message.text} /> }),
);

defineMessageAction("jsx-reply-props", { label: "x" }, async () => ({
  visibility: "public",
  // @ts-expect-error plain block JSX checks its props
  block: <GoNoGo name="x" />,
}));

export const PlainJsxReply = defineMessageAction(
  "jsx-plain",
  { label: "x" },
  async ({ message }) => ({
    visibility: "public",
    block: <GoNoGo title={message.text} />,
  }),
);

export const LaterGoNoGo = defineMessageAction("later", { label: "Later" }, ({ defer, message }) =>
  defer(async () => ({ visibility: "public", block: GoNoGo.insert({ title: message.text }) })),
);

export const SharedLater = defineMessageAction("shared", { label: "Shared" }, ({ defer }) =>
  defer(async () => ({ visibility: "public", notice: "Done" }), { visibility: "public" }),
);

export const LoudLater = defineMessageAction("loud", { label: "Loud" }, ({ defer }) =>
  // @ts-expect-error a deferral is public or private
  defer(undefined, { visibility: "everyone" }),
);

export const Deploy = defineCommand(
  "deploy",
  {
    description: "Deploy a service",
    options: type({
      service: type("string").describe("Service"),
      env: type("'prod' | 'staging'").describe("Environment"),
      "dryRun?": type("boolean").describe("Plan only"),
      "owner?": member(type({ memberId: "string", name: "string" })).describe("Owner"),
    }),
  },
  ({ options }) => {
    const service: string = options.service;
    const env: "prod" | "staging" = options.env;
    const dryRun: boolean | undefined = options.dryRun;
    const owner: string | undefined = options.owner?.memberId;
    // @ts-expect-error choice values are limited to the declared choices
    const wrong: "dev" = options.env;

    void [env, dryRun, owner, wrong];
    return { visibility: "public", block: GoNoGo.insert({ title: service }) };
  },
);

export const RecordDeploy = defineCommand(
  "record-deploy",
  {
    description: "Deploy a service",
    options: {
      service: type("string").describe("Service"),
      env: choice({ prod: "Production", staging: "Staging" }, { description: "Environment" }),
      dryRun: optional(type("boolean").describe("Plan only")),
      owner: optional(member(type("string").describe("Owner"))),
    },
  },
  ({ options }) => {
    const env: "prod" | "staging" = options.env;
    const dryRun: boolean | undefined = options.dryRun;
    const owner: string | undefined = options.owner;

    return { notice: `${options.service} ${env} ${dryRun ?? false} ${owner ?? "nobody"}` };
  },
);

defineCommand("ping", { description: "Ping" }, ({ options }) => {
  // @ts-expect-error a command without options has no option values
  void options.anything;
});

defineCommand(
  "dated",
  {
    description: "x",
    // @ts-expect-error options are schemas, not option objects
    options: { at: { type: "string", description: "When" } },
  },
  () => undefined,
);

export const Release = defineCommand(
  "release",
  {
    description: "Release a version",
    options: type({
      version: type("string").describe("Version"),
      "notes?": type("string").describe("Release notes"),
      count: type("number.integer").describe("How many"),
    }),
  },
  ({ options }) => {
    const version: string = options.version;
    const notes: string | undefined = options.notes;
    const count: number = options.count;
    // @ts-expect-error undeclared options don't exist
    void options.channel;

    return { notice: `${version} ${notes ?? ""} ${count}` };
  },
);

export const Assign = defineCommand(
  "assign",
  {
    description: "Assign a ticket",
    options: z.object({
      ticket: z.string().describe("Ticket"),
      priority: z.enum(["low", "high"]).optional().describe("Priority"),
    }),
  },
  ({ options }) => {
    const priority: "low" | "high" | undefined = options.priority;

    return { notice: `${options.ticket} ${priority ?? "low"}` };
  },
);

const env = { ...vercelEnv, REGION: z.string().default("iad1") };

export const launchpad = createReintersectApp({ name: "Launchpad", env, installConfig: teamConfig })
  .addBlock(GoNoGo)
  .addBlock(Poll)
  .addBlock(DeploymentCard)
  .addReference(Deployment)
  .addEvent(OnDecision)
  .addEvent(OnRecap)
  .addMessageAction(StartGoNoGo)
  .addMessageAction(Summarize)
  .addMessageAction(JsxReply)
  .addCommand(Deploy);

export const served: Promise<Response> = launchpad.fetch(
  new Request("https://example.com/reintersect"),
);

const manifest = manifestOf(launchpad);

export type DerivedScopes = Expect<
  Equal<
    (typeof manifest.scopes)[number],
    | "notifications:write"
    | "decisions:read"
    | "replies:write"
    | "blocks:write"
    | "calls:read"
    | "conversations:read"
  >
>;

export type DerivedEnv = Expect<
  Equal<(typeof manifest.env)[number]["key"], "VERCEL_TOKEN" | "REGION">
>;

const base = createReintersectApp({ name: "Launchpad", env, installConfig: teamConfig });

const missingBlock = base.addMessageAction(StartGoNoGo);

// @ts-expect-error StartGoNoGo replies with GoNoGo, which this app does not include
missingBlock.fetch(new Request("https://example.com"));

const missingDeferredBlock = base.addMessageAction(LaterGoNoGo);

// @ts-expect-error LaterGoNoGo answers with GoNoGo after deferring, which this app does not include
missingDeferredBlock.fetch(new Request("https://example.com"));

const missingCommandBlock = base.addCommand(Deploy);

// @ts-expect-error Deploy answers with GoNoGo, which this app does not include
missingCommandBlock.fetch(new Request("https://example.com"));

// @ts-expect-error duplicate command name
base.addCommand(Deploy).addCommand(Deploy);

const missingJsxBlock = base.addMessageAction(JsxReply);

// @ts-expect-error JsxReply lists GoNoGo in its blocks, so the requirement is recorded
missingJsxBlock.fetch(new Request("https://example.com"));

export const plainJsxOnly: Promise<Response> = base
  .addMessageAction(PlainJsxReply)
  .fetch(new Request("https://example.com"));

const missingMany = base
  .addReference(Deployment)
  .addEvent(OnDecision)
  .addMessageAction(StartGoNoGo);

// @ts-expect-error needs block:deployment-card (reference preview) and block:go-no-go (event + message action)
missingMany.fetch(new Request("https://example.com"));

// @ts-expect-error duplicate block type
base.addBlock(GoNoGo).addBlock(GoNoGo);

const ImpostorGoNoGo = defineBlock({
  type: "go-no-go",
  props: z.object({}),
  state: z.object({}),
  initialState: {},
}).render(async () => <Block summary="impostor" />);

// @ts-expect-error two different blocks with the same type
base.addBlock(GoNoGo).addBlock(ImpostorGoNoGo);

const SecondDeployment = defineReference("deployment", {
  patterns: { project: "https://vercel.com/:team/:project" },
  resolve: async ({ params }) => ({ externalId: params.project, title: params.project }),
});

// @ts-expect-error duplicate reference kind
base.addReference(Deployment).addReference(SecondDeployment);

const Unrendered = defineBlock({
  type: "unrendered",
  props: z.object({}),
  state: z.object({}),
  initialState: {},
});

// @ts-expect-error blocks need a view before they are added
base.addBlock(Unrendered);

const noEnvApp = createReintersectApp({ name: "Bare" });

// @ts-expect-error GoNoGo's promote action reads env.VERCEL_TOKEN and config.team
noEnvApp.addBlock(GoNoGo);

const wrongEnvApp = createReintersectApp({
  name: "Wrong",
  env: { VERCEL_TOKEN: z.string(), REGION: z.string() },
  installConfig: teamConfig,
});

// @ts-expect-error the app declares VERCEL_TOKEN as a plain string, the piece expects a secret
wrongEnvApp.addReference(Deployment);

const wrongConfigApp = createReintersectApp({
  name: "WrongConfig",
  env,
  installConfig: z.object({ workspace: z.string() }),
});

// @ts-expect-error the app's installConfig has no team
wrongConfigApp.addReference(Deployment);

createReintersectApp({
  name: "BadEnv",
  // @ts-expect-error env values arrive as strings
  env: { PORT: z.number() },
});

createReintersectApp({ name: "GoodEnv", env: { PORT: z.coerce.number(), DEBUG: z.stringbool() } });

defineAction("reads-undeclared-config", {}, ({ config }) => {
  // @ts-expect-error config must be declared on the piece before it can be read
  void config.team;
});

defineAction("reads-undeclared-env", { env: { REGION: z.string() } }, ({ env: actionEnv }) => {
  // @ts-expect-error only declared env keys are available
  void actionEnv.VERCEL_TOKEN;
});

export const secretsInPlay = defineAction(
  "secrets",
  { env: { VERCEL_TOKEN: secret() } },
  async ({ env: actionEnv }) => ({
    notice: `token length ${actionEnv.VERCEL_TOKEN.reveal().length}`,
  }),
);

createReintersectApp({
  name: "SelfHosted",
  hosting: "self",
  endpoint: "https://example.com/reintersect",
});

// @ts-expect-error self-hosted apps need an endpoint
createReintersectApp({ name: "NoEndpoint", hosting: "self" });

// @ts-expect-error hosted apps take no endpoint
createReintersectApp({ name: "Hosted", endpoint: "https://example.com/reintersect" });

createReintersectApp({ name: "Iconic", icon: "./assets/icon.png" });

// @ts-expect-error the app icon is an image file in the project, not an icon name
createReintersectApp({ name: "IconName", icon: "rocket" });

// @ts-expect-error the app icon is a PNG, JPEG, GIF, WebP or AVIF file
createReintersectApp({ name: "VectorIcon", icon: "./icon.svg" });
