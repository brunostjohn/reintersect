const SDK_APP_MODULE = "@reintersect/sdk/app";

const resolveApp = (entry: string) =>
  [
    `import * as userModule from ${JSON.stringify(entry)};`,
    'const isApp = (value) => typeof value === "object" && value !== null && "~spec" in value;',
    'const exportName = ["app", "default"].find((name) => isApp(userModule[name]));',
    "const app = exportName === undefined ? undefined : userModule[exportName];",
  ].join("\n");

const requireApp = (entry: string) =>
  `if (app === undefined) throw new Error(${JSON.stringify(
    `${entry} doesn't export a Reintersect app. Add export const app = createReintersectApp(...) to it.`,
  )});`;

export const inspectEntry = (entry: string, runtimeRoot: string) =>
  [
    resolveApp(entry),
    'export const appExport = exportName ?? "none";',
    `import { manifestOf, toNodeHandler } from ${JSON.stringify(SDK_APP_MODULE)};`,
    `export const manifest = app === undefined ? undefined : manifestOf(app, { runtimeRoot: ${JSON.stringify(runtimeRoot)} });`,
    'export const iconFile = app?.["~spec"].options.iconFile;',
    "export const createHandler = (env) =>",
    "  toNodeHandler({ fetch: (request) => app.fetch(request, env) });",
  ].join("\n");

export const checkEntry = (entry: string, runtimeRoot: string) =>
  [
    resolveApp(entry),
    'export const appExport = exportName ?? "none";',
    "export { app };",
    `import { manifestOf } from ${JSON.stringify(SDK_APP_MODULE)};`,
    "const settle = (run) => {",
    "  try {",
    "    return { ok: true, value: run() };",
    "  } catch (error) {",
    "    return { ok: false, message: error instanceof Error ? error.message : String(error) };",
    "  }",
    "};",
    `const runtimeRoot = ${JSON.stringify(runtimeRoot)};`,
    "export const manifest = app === undefined ? undefined : settle(() => manifestOf(app, { runtimeRoot }));",
  ].join("\n");

export const workerdEntry = (entry: string) =>
  [
    resolveApp(entry),
    requireApp(entry),
    "export default { fetch: (request, env, context) => app.fetch(request, env, context) };",
  ].join("\n");

export const nodeServerEntry = (entry: string) =>
  [
    resolveApp(entry),
    requireApp(entry),
    'import { createServer } from "node:http";',
    `import { toNodeHandler } from ${JSON.stringify(SDK_APP_MODULE)};`,
    "const port = Number(process.env.PORT ?? 8787);",
    "const server = createServer(toNodeHandler(app));",
    "server.listen(port, () => {",
    "  const address = server.address();",
    '  const bound = typeof address === "object" && address !== null ? address.port : port;',
    '  console.log("Your app is listening on http://localhost:" + bound);',
    "});",
  ].join("\n");
