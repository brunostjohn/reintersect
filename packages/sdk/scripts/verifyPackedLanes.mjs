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

const effectTypeScript = `/** @jsxImportSource @reintersect/sdk/effect */
import { Bold, type ReintersectElement } from "@reintersect/sdk/effect";

const content: ReintersectElement = <>Hello <Bold>world</Bold></>;
void content;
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
if (
  !(
    asyncJsxRuntime.includes("@reintersect/sdk/element") &&
    effectJsxRuntime.includes("@reintersect/sdk/effect/element")
  )
) {
  throw new Error("The packed SDK JSX entrypoint families do not have distinct runtime brands.");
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

const verifyConsumer = async ({ effect, name, runtime, source }) => {
  const consumerDirectory = await mkdtemp(join(tmpdir(), `reintersect-sdk-${name}-`));
  const packageScopeDirectory = join(consumerDirectory, "node_modules/@reintersect");
  const installedSdkDirectory = join(packageScopeDirectory, "sdk");

  try {
    await mkdir(packageScopeDirectory, { recursive: true });
    await cp(distDirectory, installedSdkDirectory, { recursive: true });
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
  effect: true,
  name: "effect",
  runtime: effectRuntime,
  source: effectTypeScript,
});
