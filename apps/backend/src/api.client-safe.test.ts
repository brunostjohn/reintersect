import { existsSync, readFileSync, statSync } from "node:fs";
import { builtinModules, createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC_ROOT = import.meta.dirname;
const REPO_ROOT = resolve(SRC_ROOT, "../../..");

const TRANSPILED_SOURCE = /(?<!\.d)\.[cm]?tsx?$/;

const ALLOWED_CONNECT_FILES = new Set(["apps/backend/src/connect/rpc.ts"]);

const SERVER_ONLY_FILES = new Set([
  "packages/effect/src/services/index.ts",
  "packages/database/src/index.ts",
  "packages/database/generatedClient/client.ts",
]);

const NODE_BUILTINS = new Set(builtinModules);

const DASHBOARD_DIRECT_ENTRIES = [
  "@reintersect/background-jobs/ai/approvals",
  "@reintersect/background-jobs/ai/clientTools",
  "@reintersect/background-jobs/ai/integrations",
  "@reintersect/effect/services/mcpInputFields",
  "@reintersect/effect/services/mcpToolPolicy",
];

interface ImportEdge {
  readonly importer: string;
  readonly specifier: string;
  readonly target: string | undefined;
}

const fromRoot = (file: string) => relative(REPO_ROOT, file);

const literalText = (node: ts.Expression | undefined) =>
  node !== undefined && ts.isStringLiteralLike(node) ? [node.text] : [];

const ownSpecifiers = (node: ts.Node) => {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return literalText(node.moduleSpecifier);
  }

  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    return literalText(node.arguments[0]);
  }

  return [];
};

const childNodes = (node: ts.Node) => {
  const children: Array<ts.Node> = [];
  ts.forEachChild(node, (child) => {
    children.push(child);
  });
  return children;
};

const moduleSpecifiers = (node: ts.Node): ReadonlyArray<string> => [
  ...ownSpecifiers(node),
  ...childNodes(node).flatMap(moduleSpecifiers),
];

const valueSpecifiers = (file: string) => {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
  });

  return moduleSpecifiers(ts.createSourceFile(file, outputText, ts.ScriptTarget.ESNext));
};

const isSourceSpecifier = (specifier: string) =>
  specifier.startsWith("#") ||
  specifier.startsWith("@reintersect/") ||
  (specifier.startsWith(".") && !specifier.includes("/node_modules/"));

const isServerOnlyPackage = (specifier: string) =>
  specifier === "bun" ||
  specifier.startsWith("bun:") ||
  specifier.startsWith("node:") ||
  NODE_BUILTINS.has(specifier) ||
  specifier.startsWith("@prisma/");

const resolveRelative = (importer: string, specifier: string) => {
  const base = resolve(dirname(importer), specifier);

  return [`${base}.ts`, join(base, "index.ts"), base].find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
  );
};

const resolvePackage = (importer: string, specifier: string) => {
  try {
    return createRequire(importer).resolve(specifier);
  } catch {
    return undefined;
  }
};

const resolveSource = (importer: string, specifier: string) =>
  specifier.startsWith(".")
    ? resolveRelative(importer, specifier)
    : resolvePackage(importer, specifier);

const importEdges = (file: string): ReadonlyArray<ImportEdge> =>
  valueSpecifiers(file).map((specifier) => ({
    importer: file,
    specifier,
    target: isSourceSpecifier(specifier) ? resolveSource(file, specifier) : undefined,
  }));

const walkValueGraph = (entry: string) => {
  const visited = new Set<string>();
  const edges: Array<ImportEdge> = [];
  const queue = [entry];

  while (queue.length > 0) {
    const file = queue.pop();

    if (file === undefined || visited.has(file)) {
      continue;
    }

    visited.add(file);

    if (TRANSPILED_SOURCE.test(file) && !SERVER_ONLY_FILES.has(fromRoot(file))) {
      const fileEdges = importEdges(file);
      edges.push(...fileEdges);
      queue.push(...fileEdges.flatMap(({ target }) => (target === undefined ? [] : [target])));
    }
  }

  return {
    files: [...visited].map(fromRoot),
    edges: edges.map(({ importer, specifier, target }) => ({
      importer: fromRoot(importer),
      specifier,
      target: target && fromRoot(target),
    })),
  };
};

type ValueGraph = ReturnType<typeof walkValueGraph>;

const unresolvedSourceEdges = (graph: ValueGraph) =>
  graph.edges.filter(
    ({ specifier, target }) => target === undefined && isSourceSpecifier(specifier),
  );

const serverOnlyFileEdges = (graph: ValueGraph) =>
  graph.edges.filter(({ target }) => target !== undefined && SERVER_ONLY_FILES.has(target));

const serverOnlyPackageEdges = (graph: ValueGraph) =>
  graph.edges.filter(
    ({ specifier, target }) => target === undefined && isServerOnlyPackage(specifier),
  );

const resolveFromDashboard = (specifier: string) =>
  createRequire(join(REPO_ROOT, "apps/dashboard/package.json")).resolve(specifier);

describe("backend client safety", () => {
  const graph = walkValueGraph(join(SRC_ROOT, "client.ts"));

  it("resolves the whole module graph", () => {
    expect(graph.files).toContain("apps/backend/src/api.ts");
    expect(graph.files).toContain("apps/backend/src/rpc.ts");
    expect(graph.files).toContain("apps/backend/src/errors/index.ts");
    expect(unresolvedSourceEdges(graph)).toEqual([]);
  });

  it("never reaches Connect server modules", () => {
    const connectFiles = graph.files.filter(
      (file) => file.startsWith("apps/backend/src/connect/") && !ALLOWED_CONNECT_FILES.has(file),
    );

    expect(connectFiles).toEqual([]);
  });

  it("never reaches the backend services barrel", () => {
    expect(graph.files.filter((file) => file.startsWith("apps/backend/src/services/"))).toEqual([]);
  });

  it("never reaches the effect services barrel or the Prisma runtime", () => {
    expect(serverOnlyFileEdges(graph)).toEqual([]);
  });

  it("never imports Bun, Node built-ins or Prisma packages", () => {
    expect(serverOnlyPackageEdges(graph)).toEqual([]);
  });
});

describe.each(DASHBOARD_DIRECT_ENTRIES)("dashboard entry %s client safety", (specifier) => {
  const graph = walkValueGraph(resolveFromDashboard(specifier));

  it("resolves the whole module graph", () => {
    expect(graph.files.length).toBeGreaterThan(0);
    expect(unresolvedSourceEdges(graph)).toEqual([]);
  });

  it("never reaches the effect services barrel or the Prisma runtime", () => {
    expect(serverOnlyFileEdges(graph)).toEqual([]);
  });

  it("never imports Bun, Node built-ins or Prisma packages", () => {
    expect(serverOnlyPackageEdges(graph)).toEqual([]);
  });
});
