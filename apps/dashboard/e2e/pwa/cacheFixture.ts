import type { ServerResponse } from "node:http";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { Array } from "effect";
import { build } from "vite";

type BuildVersion = "A" | "B" | "C" | "D";

const bundle = async (source: string) => {
  const result = await build({
    configFile: false,
    logLevel: "error",
    resolve: { alias: { $lib: resolve("src/lib") } },
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "pwa-cache-fixture",
        resolveId: (id) =>
          id === "fixture-entry" || id === resolve("fixture-entry") ? "\0fixture-entry" : undefined,
        load: (id) => (id === "\0fixture-entry" ? source : undefined),
      },
    ],
    build: {
      write: false,
      minify: false,
      lib: { entry: "fixture-entry", formats: ["es"], fileName: "fixture" },
    },
  });
  const [bundled] = Array.ensure(result);
  if (!(bundled && "output" in bundled)) throw new Error("Expected one fixture bundle");
  const entry = bundled.output.find((output) => output.type === "chunk" && output.isEntry);
  if (!entry || entry.type !== "chunk") throw new Error("Missing fixture entry");
  return entry.code;
};

const sharedVersion = (version: BuildVersion) => (version === "C" ? "A" : version);

const html = (version: BuildVersion) => `<!doctype html><html><body>
<h1>Loading</h1><button id="apply">Apply update</button>
<script type="module">
  import('/entry.${version}.js').catch(error => document.querySelector('h1').textContent = error.message);
  navigator.serviceWorker.register('/service-worker.js');
  document.querySelector('#apply').onclick = async () => {
    const { applyUpdate } = await import('/client.js');
    document.body.dataset.outcome = await applyUpdate();
  };
</script></body></html>`;

export const createCacheFixture = async (port: number) => {
  const workers = new Map<BuildVersion, string>();
  for (const version of ["A", "B", "C", "D"] as const) {
    workers.set(
      version,
      await bundle(`
      import { registerAppShell } from '$lib/pwa/appShell';
      import { requestWorkerActivation } from '$lib/pwa/workerActivation';
      registerAppShell([
        { url: '/', revision: '${version}' },
        { url: '/entry.${version}.js', revision: null },
        { url: '/shared.${sharedVersion(version)}.js', revision: null },
      ]);
      self.addEventListener('message', event => {
        if (event.data?.type !== 'SKIP_WAITING') return;
        event.waitUntil(requestWorkerActivation({
          registration: self.registration,
          skipWaiting: () => self.skipWaiting(),
        }).then(outcome => {
          if (outcome === 'installing') event.source?.postMessage({ type: 'UPDATE_DEFERRED' });
        }));
      });
    `),
    );
  }
  const client = await bundle(`
    import { activateWaitingWorker, awaitInstallSettled } from '$lib/updates/serviceWorkerWaiting';
    export const applyUpdate = async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      const install = await awaitInstallSettled(registration);
      if (install !== 'ready') return install;
      return activateWaitingWorker(registration);
    };
  `);
  const state = {
    version: "A" as BuildVersion,
    blocked: null as BuildVersion | null,
    held: null as ServerResponse | null,
  };
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    response.setHeader("Cache-Control", "no-store");
    if (url.pathname === "/service-worker.js") {
      response.setHeader("Content-Type", "application/javascript");
      response.end(workers.get(state.version));
      return;
    }
    if (url.pathname === "/client.js") {
      response.setHeader("Content-Type", "application/javascript");
      response.end(client);
      return;
    }
    if (url.pathname === `/entry.${state.version}.js`) {
      response.setHeader("Content-Type", "application/javascript");
      response.end(
        `import { shared } from '/shared.${sharedVersion(state.version)}.js'; document.querySelector('h1').textContent = 'Build ${state.version} ' + shared;`,
      );
      return;
    }
    if (url.pathname === `/shared.${sharedVersion(state.version)}.js`) {
      response.setHeader("Content-Type", "application/javascript");
      response.end(`export const shared = '${sharedVersion(state.version)}';`);
      return;
    }
    if (url.pathname.endsWith(".js")) {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("Missing old asset");
      return;
    }
    response.setHeader("Content-Type", "text/html");
    if (state.blocked && url.pathname === "/" && request.headers["sec-fetch-mode"] === "cors") {
      state.held = response;
      return;
    }
    response.end(html(state.version));
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));

  return {
    origin: `http://127.0.0.1:${port}`,
    deploy: (version: BuildVersion, blockInstall = false) => {
      state.version = version;
      state.blocked = blockInstall ? version : null;
    },
    installBlocked: () => state.held !== null,
    releaseInstall: () => {
      state.held?.end(html(state.version));
      state.held = null;
      state.blocked = null;
    },
    close: async () => {
      state.held?.end();
      server.closeAllConnections();
      await new Promise<void>((done, reject) =>
        server.close((error) => (error ? reject(error) : done())),
      );
    },
  };
};
