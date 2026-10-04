import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC_ROOT = import.meta.dirname;

const IMPORT_PATTERN = /^\s*(import|export)\s+(type\s+)?(?:([^;]*?)\s+from\s+)?["']([^"']+)["']/gm;

const FORBIDDEN_PACKAGES = ["@reintersect/database", "@reintersect/effect/services"];

const ALLOWED_CONNECT_FILES = new Set(["connect/rpc.ts"]);

interface ValueImport {
  readonly importer: string;
  readonly specifier: string;
}

const isTypeOnly = (typeKeyword: string | undefined, clause: string | undefined) =>
  typeKeyword !== undefined ||
  (clause !== undefined &&
    /^\{[\s\S]*\}$/.test(clause.trim()) &&
    clause
      .trim()
      .slice(1, -1)
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .every((part) => part.startsWith("type ")));

const valueSpecifiers = (source: string) =>
  [...source.matchAll(IMPORT_PATTERN)]
    .filter(([, , typeKeyword, clause]) => !isTypeOnly(typeKeyword, clause))
    .map(([, , , , specifier]) => specifier);

const resolveLocal = (importer: string, specifier: string) => {
  const base = specifier.startsWith("#")
    ? join(SRC_ROOT, specifier.slice(1))
    : resolve(dirname(importer), specifier);

  return [`${base}.ts`, join(base, "index.ts"), base].find(
    (candidate) => candidate.endsWith(".ts") && existsSync(candidate),
  );
};

const walkValueGraph = (entry: string) => {
  const visited = new Set<string>();
  const external: Array<ValueImport> = [];
  const queue = [entry];

  while (queue.length > 0) {
    const file = queue.pop();

    if (file === undefined || visited.has(file)) {
      continue;
    }

    visited.add(file);

    for (const specifier of valueSpecifiers(readFileSync(file, "utf8"))) {
      const isLocal = specifier.startsWith("#") || specifier.startsWith(".");
      const local = isLocal ? resolveLocal(file, specifier) : undefined;

      if (local === undefined) {
        external.push({ importer: relative(SRC_ROOT, file), specifier });
      } else {
        queue.push(local);
      }
    }
  }

  return { files: [...visited].map((file) => relative(SRC_ROOT, file)), external };
};

describe("api.ts client safety", () => {
  const graph = walkValueGraph(join(SRC_ROOT, "api.ts"));

  it("resolves the local module graph", () => {
    expect(graph.files).toContain("api.ts");
    expect(graph.files).toContain("errors/index.ts");
  });

  it("never reaches Connect server modules", () => {
    const connectFiles = graph.files.filter(
      (file) => file.startsWith("connect/") && !ALLOWED_CONNECT_FILES.has(file),
    );

    expect(connectFiles).toEqual([]);
  });

  it("never value-imports server-only packages", () => {
    const forbidden = graph.external.filter(({ specifier }) =>
      FORBIDDEN_PACKAGES.some((name) => specifier === name || specifier.startsWith(`${name}/`)),
    );

    expect(forbidden).toEqual([]);
  });

  it("never reaches the backend services barrel", () => {
    expect(graph.files.filter((file) => file.startsWith("services/"))).toEqual([]);
  });
});
