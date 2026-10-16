import { copyFile, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Array, pipe } from "effect";

const packageDirectory = fileURLToPath(new URL("../", import.meta.url));
const distDirectory = fileURLToPath(new URL("../dist/", import.meta.url));

const generatedOutputNames = await readdir(distDirectory);
await Promise.all(
  pipe(
    generatedOutputNames,
    Array.filter(
      (name) => name !== "cli" && name !== "effect" && !/\.(?:d\.mts|mjs)(?:\.map)?$/u.test(name),
    ),
    Array.map((name) =>
      rm(new URL(`../dist/${name}`, import.meta.url), { force: true, recursive: true }),
    ),
  ),
);
const generatedMapNames = pipe(
  await readdir(distDirectory, { recursive: true }),
  Array.filter((name) => name.endsWith(".map")),
);
await Promise.all(
  pipe(
    generatedMapNames,
    Array.map((name) => rm(new URL(`../dist/${name}`, import.meta.url), { force: true })),
  ),
);
const remainingMapNames = pipe(
  await readdir(distDirectory, { recursive: true }),
  Array.filter((name) => name.endsWith(".map")),
);
if (remainingMapNames.length > 0) {
  throw new Error(`The packed SDK contains source maps: ${remainingMapNames.join(", ")}.`);
}
const outputNames = await readdir(distDirectory, { recursive: true });
const bundledSourcePattern =
  /@reintersect\/(?:api|jsx|tiptap)|(?:^|[\\/])(?:api|jsx|tiptap)[\\/](?:src|dist)(?:[\\/]|$)/iu;
const bundledModuleReferencePattern =
  /(?:from\s*|import\s*\()\s*["']@reintersect\/(?:api|jsx|tiptap)(?:\/|["'])/iu;

const sanitizeJavaScript = (content) =>
  pipe(
    content.split("\n"),
    Array.filter(
      (line) =>
        !(
          /^\s*\/\/# sourceMappingURL=/u.test(line) ||
          (/^\s*\/\/#(?:end)?region\b/u.test(line) && bundledSourcePattern.test(line))
        ),
    ),
    Array.join("\n"),
  );

await Promise.all(
  pipe(
    outputNames,
    Array.filter((name) => /\.(?:mjs|mts)$/u.test(name)),
    Array.map(async (name) => {
      const url = new URL(`../dist/${name}`, import.meta.url);
      const content = await readFile(url, "utf8");
      const publicContent = sanitizeJavaScript(content);
      if (content !== publicContent) await writeFile(url, publicContent);
    }),
  ),
);

const sourceManifest = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
const [effectManifest, effectPlatformManifest] = await Promise.all(
  pipe(
    [
      new URL("../node_modules/effect/package.json", import.meta.url),
      new URL("../node_modules/@effect/platform/package.json", import.meta.url),
    ],
    Array.map(async (url) => JSON.parse(await readFile(url, "utf8"))),
  ),
);

const WORKSPACE_ONLY_EXPORT_PREFIX = "./internal/";

const rewriteExportTargets = (value) => {
  if (typeof value === "string") return value.replace(/^\.\/dist\//u, "./");
  if (globalThis.Array.isArray(value)) return pipe(value, Array.map(rewriteExportTargets));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    pipe(
      Object.entries(value),
      Array.map(([key, target]) => [key, rewriteExportTargets(target)]),
    ),
  );
};

const publishManifest = {
  name: sourceManifest.name,
  version: sourceManifest.version,
  description: sourceManifest.description,
  license: sourceManifest.license,
  private: sourceManifest.private,
  type: sourceManifest.type,
  sideEffects: sourceManifest.sideEffects,
  exports: rewriteExportTargets(
    Object.fromEntries(
      Object.entries(sourceManifest.exports).filter(
        ([subpath]) => !subpath.startsWith(WORKSPACE_ONLY_EXPORT_PREFIX),
      ),
    ),
  ),
  bin: rewriteExportTargets(sourceManifest.bin),
  keywords: sourceManifest.keywords,
  repository: sourceManifest.repository,
  homepage: sourceManifest.homepage,
  bugs: sourceManifest.bugs,
  publishConfig: {
    access: sourceManifest.publishConfig.access,
  },
  peerDependencies: {
    ...sourceManifest.peerDependencies,
    "@effect/platform": effectPlatformManifest.version,
    effect: effectManifest.version,
  },
  peerDependenciesMeta: sourceManifest.peerDependenciesMeta,
};

await Promise.all([
  copyFile(`${packageDirectory}/README.md`, `${distDirectory}/README.md`),
  writeFile(`${distDirectory}/package.json`, `${JSON.stringify(publishManifest, null, 2)}\n`),
]);

const publishedNames = pipe(
  await readdir(distDirectory, { recursive: true }),
  Array.filter(
    (name) => /(?:\.d\.mts|\.mjs)$/u.test(name) || /^(?:README\.md|package\.json)$/u.test(name),
  ),
);
const publishedFiles = await Promise.all(
  pipe(
    publishedNames,
    Array.map(async (name) => ({
      content: await readFile(new URL(`../dist/${name}`, import.meta.url), "utf8"),
      name,
    })),
  ),
);

const privateReference = pipe(
  publishedFiles,
  Array.findFirst(({ content }) => bundledModuleReferencePattern.test(content)),
);
if (privateReference._tag === "Some") {
  throw new Error(
    `The packed SDK leaks a bundled workspace package through ${privateReference.value.name}.`,
  );
}

const asyncExternalImport = pipe(
  publishedFiles,
  Array.filter(
    ({ name }) => name.endsWith(".mjs") && !name.startsWith("effect/") && !name.startsWith("cli/"),
  ),
  Array.findFirst(({ content }) => /\bfrom\s*["'](?!\.{1,2}\/)/u.test(content)),
);
if (asyncExternalImport._tag === "Some") {
  throw new Error(
    `The async SDK has an external runtime import in ${asyncExternalImport.value.name}.`,
  );
}

const assertDeclarationBudget = async (name) => {
  const declaration = await readFile(new URL(`../dist/${name}.d.mts`, import.meta.url), "utf8");
  const declarationBytes = Buffer.byteLength(declaration);
  const longestDeclarationLine = pipe(
    declaration.split("\n"),
    Array.reduce(0, (longest, line) => Math.max(longest, line.length)),
  );
  if (declarationBytes > 2_000_000 || longestDeclarationLine > 250_000) {
    throw new Error(
      `The ${name} declaration budget was exceeded (${declarationBytes} bytes, ${longestDeclarationLine} columns).`,
    );
  }
};

await Promise.all(
  pipe(["app", "effect/app", "effect/index", "index"], Array.map(assertDeclarationBudget)),
);

// The dts pipeline emits declaration/JS siblings in place next to api/jsx/sdk
// sources and reads them back mid-build. Left behind, they shadow the .ts
// sources under Vite/Vitest (extensionless relative imports resolve .js
// first), silently running stale code in consumers' tests. Sweep them once
// the build no longer needs them.
