import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../src", import.meta.url));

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

await removeGeneratedTypes(src);
