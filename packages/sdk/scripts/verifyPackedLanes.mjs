import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const packageDirectory = fileURLToPath(new URL("../", import.meta.url));
const distDirectory = fileURLToPath(new URL("../dist/", import.meta.url));
const require = createRequire(import.meta.url);
const tsgoManifestPath = require.resolve("@reintersect/typescript-config/package.json");
const tsgoBin = join(dirname(tsgoManifestPath), require(tsgoManifestPath).bin.tsgo);

const asyncTypeScript = `/** @jsxImportSource @reintersect/sdk */
import { Bold, type ReintersectElement } from "@reintersect/sdk";

const content: ReintersectElement = <>Hello <Bold>world</Bold></>;
void content;
`;

const appTypeScript = `/** @jsxImportSource @reintersect/sdk */
import { createReintersectApp, defineBlock, type ReintersectSchema } from "@reintersect/sdk/app";
import { Actions, Block, Button, Text } from "@reintersect/sdk/components";

declare const props: ReintersectSchema<{ readonly title: string }>;
declare const state: ReintersectSchema<{ readonly open: boolean }>;

const Card = defineBlock({ type: "card", props, state, initialState: { open: true } }).render(
  (input) => (
    <Block summary={input.title}>
      <Text>{input.title}</Text>
      <Actions>
        <Button type="link" label="Open" href="https://example.com" />
      </Actions>
    </Block>
  ),
);

export const app = createReintersectApp({ name: "Consumer" }).addBlock(Card);
export const handler: (request: Request) => Promise<Response> = app.fetch;
`;

const appRuntime = `
import { createReintersectApp, manifestOf } from "@reintersect/sdk/app";
import { Block, Text } from "@reintersect/sdk/components";

const app = createReintersectApp({ name: "Consumer" });
const element = Block({ summary: "Consumer", children: Text({ children: "Ready" }) });
if (typeof app.fetch !== "function" || element === undefined) throw new Error("App entrypoints failed.");
if (manifestOf(app).slug !== "consumer") throw new Error("Manifest generation failed.");
`;

const effectTypeScript = `/** @jsxImportSource @reintersect/sdk/effect */
import { Bold, type ReintersectElement } from "@reintersect/sdk/effect";

const content: ReintersectElement = <>Hello <Bold>world</Bold></>;
void content;
`;

const effectAppTypeScript = `/** @jsxImportSource @reintersect/sdk */
import { Actions, Block, Button } from "@reintersect/sdk/components";
import {
  createReintersectApp,
  defineAction,
  defineBlock,
  provide,
  ReintersectApp,
} from "@reintersect/sdk/effect/app";
import { Context, Layer, Schema } from "effect";

class Greeter extends Context.Tag("Greeter")<Greeter, { readonly name: string }>() {}

const Greeted = Schema.Struct({ greeted: Schema.Boolean });

const greet = defineAction("greet", { state: Greeted }, function* () {
  const { name } = yield* Greeter;
  return { state: { greeted: name.length > 0 } };
});

const Card = defineBlock({
  type: "card",
  props: Schema.Struct({ title: Schema.String }),
  state: Greeted,
  initialState: { greeted: false },
  actions: { greet },
}).render((input, { actions }) => (
  <Block summary={input.title}>
    <Actions>
      <Button label="Greet" action={actions.greet} />
    </Actions>
  </Block>
));

const app = createReintersectApp({ name: "Consumer" }).addBlock(Card);
export const handler: (request: Request) => Promise<Response> = provide(
  app,
  Layer.succeed(Greeter, { name: "Ada" }),
).fetch;
export const routes = ReintersectApp.layer(app);
`;

const effectAppRuntime = `
import { Block, Text } from "@reintersect/sdk/components";
import {
  createReintersectApp,
  defineBlock,
  manifestOf,
  provide,
  ReintersectApp,
} from "@reintersect/sdk/effect/app";
import { Context, Layer, Schema } from "effect";

const Card = defineBlock({
  type: "card",
  props: Schema.Struct({ title: Schema.String }),
  state: Schema.Struct({}),
  initialState: {},
}).render((input) => Block({ summary: input.title, children: Text({ children: input.title }) }));
const app = createReintersectApp({ name: "Consumer" }).addBlock(Card);
const Greeter = Context.Tag("Greeter")();
if (typeof provide(app, Layer.succeed(Greeter, {})).fetch !== "function") throw new Error("Effect app fetch failed.");
if (!Layer.isLayer(ReintersectApp.layer(app))) throw new Error("Effect app layer failed.");
if (manifestOf(app).blocks[0]?.type !== "card") throw new Error("Effect app manifest failed.");
`;

const asyncRuntime = `
import { Bold } from "@reintersect/sdk";
import { Fragment, jsx, jsxs } from "@reintersect/sdk/jsx-runtime";
import { jsxDEV } from "@reintersect/sdk/jsx-dev-runtime";

const content = jsxs(Fragment, { children: ["Hello ", jsx(Bold, { children: "world" })] });
const developmentContent = jsxDEV(Bold, { children: "development" });
if (content === undefined || developmentContent === undefined) throw new Error("Async JSX failed.");
`;

const effectRuntime = `
import { Bold } from "@reintersect/sdk/effect";
import { Fragment, jsx, jsxs } from "@reintersect/sdk/effect/jsx-runtime";
import { jsxDEV } from "@reintersect/sdk/effect/jsx-dev-runtime";

const content = jsxs(Fragment, { children: ["Hello ", jsx(Bold, { children: "world" })] });
const developmentContent = jsxDEV(Bold, { children: "development" });
if (content === undefined || developmentContent === undefined) throw new Error("Effect JSX failed.");
`;

const mcpTypeScript = `import {
  type ReintersectAuthInfo,
  ReintersectTokenInvalidError,
  type ReintersectTokenVerifier,
  verifyReintersectToken,
} from "@reintersect/sdk/mcp";

const verify: ReintersectTokenVerifier = verifyReintersectToken({
  audience: "https://mcp.example.com",
});
export const caller = (request: Request): Promise<ReintersectAuthInfo | undefined> =>
  verify(request);
export const invalid: typeof ReintersectTokenInvalidError = ReintersectTokenInvalidError;
`;

const mcpRuntime = `
import { ReintersectTokenInvalidError, verifyReintersectToken } from "@reintersect/sdk/mcp";

const verify = verifyReintersectToken({ audience: "https://mcp.example.com" });
const caller = await verify(new Request("https://mcp.example.com/mcp"));
if (caller !== undefined || typeof ReintersectTokenInvalidError !== "function") throw new Error("MCP entrypoint failed.");
`;

const testingTypeScript = `/** @jsxImportSource @reintersect/sdk */
import { createReintersectApp, defineBlock, type ReintersectSchema } from "@reintersect/sdk/app";
import { Block, Text } from "@reintersect/sdk/components";
import {
  createTestHost,
  type PromiseTestHost,
  TREE_LIMITS,
  testViewer,
  textOf,
} from "@reintersect/sdk/testing";

declare const props: ReintersectSchema<{ readonly title: string }>;
declare const state: ReintersectSchema<{ readonly open: boolean }>;

const Card = defineBlock({ type: "card", props, state, initialState: { open: true } }).render(
  (input) => (
    <Block summary={input.title}>
      <Text>{input.title}</Text>
    </Block>
  ),
);
const app = createReintersectApp({ name: "Consumer" }).addBlock(Card);

export const host: PromiseTestHost<typeof app> = createTestHost(app).as(testViewer("Grace"));
export const text = async (): Promise<string> =>
  textOf((await host.insert(Card, { title: "Ready" })).tree);
export const nodes: number = TREE_LIMITS.nodes;
`;

const testingRuntime = `
import { createReintersectApp } from "@reintersect/sdk/app";
import { checkTree, createTestHost, TREE_LIMITS, testViewer } from "@reintersect/sdk/testing";

const tree = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Ready" },
  content: [{ type: "uiText", content: [{ type: "text", text: "Ready" }] }],
};
const host = createTestHost(createReintersectApp({ name: "Consumer" }));
if (!((await host.now()) instanceof Date)) throw new Error("Testing host failed.");
if (checkTree(tree).length !== 0 || TREE_LIMITS.nodes <= 0) throw new Error("Tree checks failed.");
if (testViewer("Grace").memberId !== "member_grace") throw new Error("Test viewers failed.");
`;

const recipesTypeScript = `import { createReintersectApp } from "@reintersect/sdk/app";
import { type PollState, poll } from "@reintersect/sdk/recipes";

const Lunch = poll({
  type: "lunch-poll",
  choices: ["pizza", "sushi"],
  choiceLabels: { pizza: "Pizza", sushi: "Sushi" },
});

export const app = createReintersectApp({ name: "Consumer" }).addBlock(Lunch);
export type LunchState = PollState;
`;

const recipesRuntime = `
import { createReintersectApp, manifestOf } from "@reintersect/sdk/app";
import { poll } from "@reintersect/sdk/recipes";

const Lunch = poll({
  type: "lunch-poll",
  choices: ["pizza", "sushi"],
  choiceLabels: { pizza: "Pizza", sushi: "Sushi" },
});
const app = createReintersectApp({ name: "Consumer" }).addBlock(Lunch);
if (manifestOf(app).blocks[0]?.type !== "lunch-poll") throw new Error("Recipes failed.");
`;

const effectRecipesTypeScript = `import { createReintersectApp } from "@reintersect/sdk/effect/app";
import { poll } from "@reintersect/sdk/effect/recipes";

const Lunch = poll({
  type: "lunch-poll",
  choices: ["pizza", "sushi"],
  choiceLabels: { pizza: "Pizza", sushi: "Sushi" },
});

export const app = createReintersectApp({ name: "Consumer" }).addBlock(Lunch);
`;

const effectRecipesRuntime = `
import { createReintersectApp, manifestOf } from "@reintersect/sdk/effect/app";
import { poll } from "@reintersect/sdk/effect/recipes";

const Lunch = poll({
  type: "lunch-poll",
  choices: ["pizza", "sushi"],
  choiceLabels: { pizza: "Pizza", sushi: "Sushi" },
});
const app = createReintersectApp({ name: "Consumer" }).addBlock(Lunch);
if (manifestOf(app).blocks[0]?.type !== "lunch-poll") throw new Error("Effect recipes failed.");
`;

const effectTestingTypeScript = `import { createReintersectApp } from "@reintersect/sdk/effect/app";
import { poll } from "@reintersect/sdk/effect/recipes";
import {
  type ReintersectTestDeliveryFailure,
  ReintersectTestHost,
  TREE_LIMITS,
} from "@reintersect/sdk/effect/testing";
import { Effect } from "effect";

const Lunch = poll({
  type: "lunch-poll",
  choices: ["pizza", "sushi"],
  choiceLabels: { pizza: "Pizza", sushi: "Sushi" },
});
const app = createReintersectApp({ name: "Consumer" }).addBlock(Lunch);

export const summary: Effect.Effect<string, ReintersectTestDeliveryFailure> = Effect.gen(function* () {
  const host = yield* ReintersectTestHost;
  const block = yield* host.insert(Lunch, { question: "Lunch?" });

  return block.tree.attrs.summary;
}).pipe(Effect.provide(ReintersectTestHost.layer(app)));
export const nodes: number = TREE_LIMITS.nodes;
`;

const effectTestingRuntime = `
import { createReintersectApp } from "@reintersect/sdk/effect/app";
import { poll } from "@reintersect/sdk/effect/recipes";
import { ReintersectTestHost } from "@reintersect/sdk/effect/testing";
import { Effect } from "effect";

const Lunch = poll({
  type: "lunch-poll",
  choices: ["pizza", "sushi"],
  choiceLabels: { pizza: "Pizza", sushi: "Sushi" },
});
const app = createReintersectApp({ name: "Consumer" }).addBlock(Lunch);
const summary = await Effect.gen(function* () {
  const host = yield* ReintersectTestHost;
  const block = yield* host.insert(Lunch, { question: "Lunch?" });

  return block.tree.attrs.summary;
}).pipe(Effect.provide(ReintersectTestHost.layer(app)), Effect.runPromise);
if (typeof summary !== "string" || summary.length === 0) throw new Error("Effect testing failed.");
`;

const outputFiles = await readdir(distDirectory, { recursive: true });
const sourceMaps = outputFiles.filter((name) => name.endsWith(".map"));
if (sourceMaps.length > 0) {
  throw new Error(`The packed SDK contains source maps: ${sourceMaps.join(", ")}.`);
}

const publishedSources = await Promise.all(
  outputFiles
    .filter((name) => /\.(?:mjs|mts)$/u.test(name))
    .map(async (name) => ({ content: await readFile(join(distDirectory, name), "utf8"), name })),
);
const sourceMapReferences = publishedSources.filter(({ content }) =>
  content.includes("sourceMappingURL"),
);
if (sourceMapReferences.length > 0) {
  throw new Error(
    `The packed SDK references source maps from: ${sourceMapReferences.map(({ name }) => name).join(", ")}.`,
  );
}

const asyncJsxRuntime = publishedSources
  .filter(({ name }) => name.endsWith(".mjs") && !name.startsWith("effect/"))
  .map(({ content }) => content)
  .join("\n");
const effectJsxRuntime = publishedSources
  .filter(({ name }) => name.endsWith(".mjs") && name.startsWith("effect/"))
  .map(({ content }) => content)
  .join("\n");
const sharedBrand = "@reintersect/jsx/element";
const retiredBrands = ["@reintersect/sdk/element", "@reintersect/sdk/effect/element"];
if (
  !(asyncJsxRuntime.includes(sharedBrand) && effectJsxRuntime.includes(sharedBrand)) ||
  retiredBrands.some((brand) => asyncJsxRuntime.includes(brand) || effectJsxRuntime.includes(brand))
) {
  throw new Error(`The packed SDK JSX entrypoint families must share the ${sharedBrand} brand.`);
}

const linkEffectPeers = async (consumerDirectory) => {
  const modulesDirectory = join(consumerDirectory, "node_modules");
  const effectScopeDirectory = join(modulesDirectory, "@effect");

  await mkdir(effectScopeDirectory, { recursive: true });
  await Promise.all([
    symlink(join(packageDirectory, "node_modules/effect"), join(modulesDirectory, "effect")),
    symlink(
      join(packageDirectory, "node_modules/@effect/platform"),
      join(effectScopeDirectory, "platform"),
    ),
  ]);
};

const installSdk = async (consumerDirectory) => {
  const packageScopeDirectory = join(consumerDirectory, "node_modules/@reintersect");
  const installedSdkDirectory = join(packageScopeDirectory, "sdk");

  await mkdir(packageScopeDirectory, { recursive: true });
  await cp(distDirectory, installedSdkDirectory, { recursive: true });
  return installedSdkDirectory;
};

const verifyConsumer = async ({ effect, name, runtime, source }) => {
  const consumerDirectory = await mkdtemp(join(tmpdir(), `reintersect-sdk-${name}-`));

  try {
    await installSdk(consumerDirectory);
    if (effect) await linkEffectPeers(consumerDirectory);
    await writeFile(join(consumerDirectory, "consumer.tsx"), source);

    execFileSync(
      process.execPath,
      [
        tsgoBin,
        "--jsx",
        "react-jsx",
        "--lib",
        "ESNext,DOM,DOM.Iterable",
        "--module",
        "NodeNext",
        "--moduleResolution",
        "NodeNext",
        "--noEmit",
        "--strict",
        "--skipLibCheck",
        "--target",
        "ES2022",
        "consumer.tsx",
      ],
      { cwd: consumerDirectory, stdio: "inherit" },
    );
    execFileSync(process.execPath, ["--input-type=module", "--eval", runtime], {
      cwd: consumerDirectory,
      stdio: "inherit",
    });
  } finally {
    await rm(consumerDirectory, { force: true, recursive: true });
  }
};

await verifyConsumer({
  effect: false,
  name: "async",
  runtime: asyncRuntime,
  source: asyncTypeScript,
});
await verifyConsumer({
  effect: false,
  name: "app",
  runtime: appRuntime,
  source: appTypeScript,
});
await verifyConsumer({
  effect: true,
  name: "effect",
  runtime: effectRuntime,
  source: effectTypeScript,
});
await verifyConsumer({
  effect: true,
  name: "effect-app",
  runtime: effectAppRuntime,
  source: effectAppTypeScript,
});
await verifyConsumer({ effect: false, name: "mcp", runtime: mcpRuntime, source: mcpTypeScript });
await verifyConsumer({
  effect: false,
  name: "testing",
  runtime: testingRuntime,
  source: testingTypeScript,
});
await verifyConsumer({
  effect: false,
  name: "recipes",
  runtime: recipesRuntime,
  source: recipesTypeScript,
});
await verifyConsumer({
  effect: true,
  name: "effect-recipes",
  runtime: effectRecipesRuntime,
  source: effectRecipesTypeScript,
});
await verifyConsumer({
  effect: true,
  name: "effect-testing",
  runtime: effectTestingRuntime,
  source: effectTestingTypeScript,
});

const verifyBin = async () => {
  const consumerDirectory = await mkdtemp(join(tmpdir(), "reintersect-sdk-bin-"));

  try {
    const installedSdkDirectory = await installSdk(consumerDirectory);
    const manifest = JSON.parse(
      await readFile(join(installedSdkDirectory, "package.json"), "utf8"),
    );
    const printed = execFileSync(
      process.execPath,
      [join(installedSdkDirectory, manifest.bin.reintersect), "--version"],
      { cwd: consumerDirectory, encoding: "utf8" },
    );
    if (!printed.includes(manifest.version)) {
      throw new Error(`The packed reintersect bin printed "${printed.trim()}" for --version.`);
    }
  } finally {
    await rm(consumerDirectory, { force: true, recursive: true });
  }
};

await verifyBin();
