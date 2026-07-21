import { rm } from "node:fs/promises";

await Promise.all(
  [
    "../tsconfig.tsbuildinfo",
    "../tsconfig.build.tsbuildinfo",
    "../tsconfig.bundle.tsbuildinfo",
  ].map((path) => rm(new URL(path, import.meta.url), { force: true })),
);
