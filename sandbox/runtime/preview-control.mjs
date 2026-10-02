import { once } from "node:events";
import { chmod, mkdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname } from "node:path";
import { warmPreview } from "./preview-warm.mjs";

const describeError = (error) =>
  (error instanceof Error ? error.message : String(error)).replaceAll(/\s+/g, " ");

const startWarm = (warms, target) => {
  const startedAt = performance.now();
  const finish = (state, modules) =>
    warms.set(target.port, { state, modules, startedAt, endedAt: performance.now() });

  warms.set(target.port, { state: "running", modules: 0, startedAt });
  warmPreview(target).then(
    (result) => finish("done", result.modules),
    (error) => {
      finish("failed", 0);
      process.stderr.write(
        `preview-gateway: warm for port ${target.port} failed: ${describeError(error)}\n`,
      );
    },
  );
};

const isUnwarmed = (warms, port) => (warms.get(port)?.state ?? "failed") === "failed";

const warmTarget = (body, validTarget) => {
  const { port, protocol, host } = body ?? {};

  if (!Number.isInteger(port) || typeof host !== "string") return undefined;
  if (!validTarget({ port: String(port), host, protocol })) return undefined;

  return { port, protocol, host };
};

const answerJson = (response, status, payload) => {
  const body = JSON.stringify(payload);

  response.writeHead(status, {
    "content-type": "application/json",
    "content-length": String(Buffer.byteLength(body)),
  });
  response.end(body);
};

const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const readJson = (request) =>
  new Promise((resolve) => {
    const chunks = [];

    request.on("data", (chunk) => chunks.push(chunk));
    request.on("error", () => resolve(undefined));
    request.on("end", () => resolve(parseJson(Buffer.concat(chunks).toString("utf8"))));
  });

const warmStatus = ({ state, modules, startedAt, endedAt }) => ({
  state,
  modules,
  ms: Math.round((endedAt ?? performance.now()) - startedAt),
});

const answerWarm = ({ response, warms, target }) => {
  if (target === undefined) {
    answerJson(response, 400, { error: "invalid_request" });
    return;
  }
  if (warms.get(target.port)?.state === "running") {
    answerJson(response, 202, { status: "running" });
    return;
  }

  answerJson(response, 202, { status: "started" });
  startWarm(warms, target);
};

const answerControl =
  ({ warms, validTarget }) =>
  (request, response) => {
    if (request.method === "POST" && request.url === "/warm") {
      readJson(request).then((body) =>
        answerWarm({ response, warms, target: warmTarget(body, validTarget) }),
      );
      return;
    }
    if (request.method === "GET" && request.url === "/status") {
      const statuses = [...warms].map(([port, warm]) => [port, warmStatus(warm)]);

      answerJson(response, 200, { warms: Object.fromEntries(statuses) });
      return;
    }

    answerJson(response, 404, { error: "not_found" });
  };

const listenControl = async ({ socketPath, warms, validTarget }) => {
  const control = createServer(answerControl({ warms, validTarget }));

  await mkdir(dirname(socketPath), { recursive: true, mode: 0o700 });
  await rm(socketPath, { force: true });
  control.listen(socketPath);
  await once(control, "listening");
  await chmod(socketPath, 0o600);

  return control;
};

export const createWarmControl = ({ validTarget }) => {
  const warms = new Map();

  return {
    warmIfCold: (target) => {
      if (isUnwarmed(warms, target.port)) startWarm(warms, target);
    },
    listen: (socketPath) => listenControl({ socketPath, warms, validTarget }),
  };
};
