import { rm } from "node:fs/promises";

await Promise.all(
  [
    "../tsconfig.tsbuildinfo",
    "../tsconfig.build.tsbuildinfo",
    "../tsconfig.bundle.tsbuildinfo",
  ].map((path) => rm(new URL(path, import.meta.url), { force: true })),
);

await rm(new URL("../dist", import.meta.url), { force: true, recursive: true });

// tsc -b emits declarations for the sdk, api and jsx sources into this scratch
// directory rather than beside those sources, where they would be picked up by
// consumers' bundlers. Drop it alongside the build info it pairs with.
await rm(new URL("../.tsbuild", import.meta.url), { force: true, recursive: true });
