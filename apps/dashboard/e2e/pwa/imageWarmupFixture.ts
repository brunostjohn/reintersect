import { createServer } from "node:http";
import { resolve } from "node:path";
import { Array } from "effect";
import { build } from "vite";

const bundle = async (source: string) => {
  const result = await build({
    configFile: false,
    logLevel: "error",
    resolve: { alias: { $lib: resolve("src/lib") } },
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "image-warmup-fixture",
        resolveId: (id) =>
          id === "image-fixture" || id === resolve("image-fixture") ? "\0image-fixture" : undefined,
        load: (id) => (id === "\0image-fixture" ? source : undefined),
      },
    ],
    build: { write: false, minify: false, lib: { entry: "image-fixture", formats: ["es"] } },
  });
  const [bundled] = Array.ensure(result);
  if (!(bundled && "output" in bundled)) throw new Error("Missing bundle");
  const entry = bundled.output.find((output) => output.type === "chunk" && output.isEntry);
  if (entry?.type !== "chunk") throw new Error("Missing entry");
  return entry.code;
};

export const createImageWarmupFixture = async (port: number) => {
  const client = await bundle(`
    import { Effect } from 'effect';
    import { warmImages } from '$lib/prefetches/imageWarmup';
    globalThis.warm = images => Effect.runPromise(warmImages({
      images, viewportWidth: innerWidth, pixelRatio: devicePixelRatio,
    }));
  `);
  const worker = await bundle(`
    import { registerGeneratedBannerCache } from '$lib/pwa/generatedBannerStrategy';
    registerGeneratedBannerCache();
    self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
    self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
  `);
  const server = createServer((request, response) => {
    const script = request.url === "/client.js" ? client : worker;
    if (request.url === "/client.js" || request.url === "/worker.js") {
      response.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" });
      response.end(script);
      return;
    }
    response.writeHead(200, { "content-type": "text/html" });
    response.end(
      '<script type="module" src="/client.js"></script><script>navigator.serviceWorker.register("/worker.js")</script>',
    );
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  return {
    origin: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((done, reject) =>
        server.close((error) => (error ? reject(error) : done())),
      ),
  };
};
