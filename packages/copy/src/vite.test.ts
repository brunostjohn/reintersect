import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build, createServer } from "vite";
import { expect, it, vi } from "vitest";
import { copyVitePlugin } from "./vite.ts";

const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const FIXTURE_ID = "virtual:copy-fixture";

it("omits development maps for generated messages while retaining normal source maps", async () => {
  const server = await createServer({
    configFile: false,
    root: PACKAGE_ROOT,
    plugins: [copyVitePlugin()],
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false },
  });

  try {
    const generated = await server.transformRequest("/src/paraglide-vite/messages/en.js");
    const handwritten = await server.transformRequest("/src/vite.ts");

    expect(generated?.map?.mappings).toBe("");
    expect(handwritten?.map?.mappings).toBeTruthy();
  } finally {
    await server.close();
  }
}, 60_000);

it("keeps development copy compact without replacing production or Metro output", async () => {
  const directory = await mkdtemp(join(tmpdir(), "copy-vite-"));

  try {
    const canonicalIndex = join(PACKAGE_ROOT, "src/paraglide/messages/_index.js");

    for (const mode of ["production", "development"]) {
      vi.stubEnv("NODE_ENV", mode);

      await build({
        configFile: false,
        root: PACKAGE_ROOT,
        logLevel: "silent",
        plugins: [
          copyVitePlugin(),
          {
            name: "copy-fixture",
            resolveId: (id) => (id === FIXTURE_ID ? FIXTURE_ID : undefined),
            load: (id) =>
              id === FIXTURE_ID
                ? `import { m } from "@reintersect/copy/messages";
                   import { getLocale } from "@reintersect/copy/runtime";
                   import pwa from "@reintersect/copy/messages/en/pwa.json";
                   export const message = m.common_actions_save();
                   export const plural = m.common_counts_messages({ count: 2 });
                   export const shortName = pwa.pwa_short_name;
                   export const locale = getLocale();`
                : undefined,
          },
        ],
        build: {
          outDir: join(directory, mode),
          minify: false,
          sourcemap: true,
          rolldownOptions: {
            input: FIXTURE_ID,
            preserveEntrySignatures: "strict",
            output: { format: "es", entryFileNames: "copy.mjs" },
          },
        },
      });

      const bundlePath = join(directory, mode, "copy.mjs");
      const bundle = await readFile(bundlePath, "utf8");
      const messages = await import(pathToFileURL(bundlePath).href);

      expect(messages.message).toBe("Save");
      expect(messages.plural).toBe("2 messages");
      expect(messages.shortName).toBe("Reintersect");
      expect(messages.locale).toBe("en");
      if (mode === "production") {
        expect(bundle).not.toContain("It's good to see you.");
        expect(bundle.length).toBeLessThan(50_000);
        const sourceMap = JSON.parse(await readFile(`${bundlePath}.map`, "utf8"));

        expect(sourceMap.sources.length).toBeGreaterThan(0);
      }

      expect(await readFile(canonicalIndex, "utf8")).toContain("./common_actions_save.js");
    }

    const developmentIndex = await readFile(
      join(PACKAGE_ROOT, "src/paraglide-vite/messages/_index.js"),
      "utf8",
    );

    expect(developmentIndex).toContain('from "./en.js"');
    expect(developmentIndex).not.toContain("./common_actions_save.js");
  } finally {
    vi.unstubAllEnvs();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
