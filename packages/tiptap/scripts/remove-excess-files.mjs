import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../src", import.meta.url));
const dist = fileURLToPath(new URL("../dist", import.meta.url));
const TEST_ARTIFACT_PATTERN = /(?:^|\.)(?:test|spec)(?:\.|$)/;

const removeGeneratedTypes = async (dir) => {
  const entries = await readdir(dir, { withFileTypes: true });

  await Promise.all(
    entries.map(async (entry) => {
      const path = join(dir, entry.name);

      if (entry.isDirectory()) {
        await removeGeneratedTypes(path);
        return;
      }

      if (entry.name.endsWith(".d.ts") || entry.name.endsWith(".d.ts.map")) {
        await rm(path, { force: true });
      }
    }),
  );
};

const removeTestArtifacts = async (dir) => {
  const entries = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });

  await Promise.all(
    entries.map(async (entry) => {
      const path = join(dir, entry.name);

      if (entry.name === "__test__" || TEST_ARTIFACT_PATTERN.test(entry.name)) {
        await rm(path, { force: true, recursive: true });
        return;
      }

      if (entry.isDirectory()) {
        await removeTestArtifacts(path);
      }
    }),
  );
};

await Promise.all([removeGeneratedTypes(src), removeTestArtifacts(dist)]);
