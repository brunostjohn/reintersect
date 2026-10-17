import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import * as ts from "typescript";

const sourcePath = (path) =>
  [path, path.replace(/\.js$/, ".ts"), `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find(
    (candidate) =>
      existsSync(candidate) &&
      statSync(candidate).isFile() &&
      /\.(?:[cm]?[jt]sx?|svelte)$/.test(candidate) &&
      !/\/(?:generated|paraglide|dist|node_modules)\//.test(candidate),
  );

const exportTarget = (value) => {
  if (typeof value === "string") return value;
  const targets = Object.values(value ?? {});
  return targets.length > 0 &&
    targets.every((target) => typeof target === "string" && target === targets[0])
    ? targets[0]
    : undefined;
};

const localPath = ({ file, specifier, directory, manifest }) => {
  if (specifier.startsWith(".")) return sourcePath(resolve(dirname(file), specifier));
  if (!specifier.startsWith("#")) return undefined;

  const entry = Object.entries(manifest.imports ?? {})
    .sort(([left], [right]) => right.length - left.length)
    .find(([pattern]) => {
      const [prefix, suffix = ""] = pattern.split("*");
      return pattern.includes("*")
        ? specifier.startsWith(prefix) && specifier.endsWith(suffix)
        : pattern === specifier;
    });
  if (!entry) return undefined;

  const [key, value] = entry;
  const target = exportTarget(value);
  if (typeof target !== "string") return undefined;

  const [prefix, suffix = ""] = key.split("*");
  const replacement = specifier.slice(prefix.length, specifier.length - suffix.length);
  return sourcePath(resolve(directory, target.replace("*", replacement)));
};

const parse = (file, code) => ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);

const reexportSymbols = (node, child) => {
  if (!node.exportClause) return [...child.symbols].filter(([name]) => name !== "default");
  if (!ts.isNamedExports(node.exportClause)) return [];
  return node.exportClause.elements.flatMap((entry) => {
    if (entry.isTypeOnly) return [];
    const origin = child.symbols.get(entry.propertyName?.text ?? entry.name.text);
    return origin ? [[entry.name.text, origin]] : [];
  });
};

const exportedDeclarationNames = (node) => {
  if (!node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) return [];
  if (node.modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword))
    return ["default"];
  if (ts.isVariableStatement(node))
    return node.declarationList.declarations.flatMap((entry) =>
      ts.isIdentifier(entry.name) ? [entry.name.text] : [],
    );
  return node.name && ts.isIdentifier(node.name) ? [node.name.text] : [];
};

const unambiguousSymbols = (entries) => {
  const origins = new Map();
  const ambiguous = new Set();
  for (const [name, origin] of entries) {
    if (origins.has(name) && origins.get(name) !== origin) ambiguous.add(name);
    origins.set(name, origin);
  }

  return new Map([...origins].filter(([name]) => !ambiguous.has(name)));
};

export const createLeafImportIndex = (manifestPaths) =>
  new Map(
    manifestPaths.flatMap((manifestPath) => {
      const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
      const directory = dirname(manifestPath);
      const cache = new Map();
      const collect = (file, ancestors = new Set()) => {
        if (ancestors.has(file))
          return { symbols: new Map(), files: new Set([file]), cyclic: true };
        if (cache.has(file)) return cache.get(file);

        const next = new Set([...ancestors, file]);
        const nodes = file.endsWith(".svelte")
          ? []
          : parse(file, readFileSync(file, "utf8")).statements;
        const branches = nodes.flatMap((node) => {
          if (!(ts.isExportDeclaration(node) && node.moduleSpecifier) || node.isTypeOnly) return [];
          const target = localPath({
            file,
            specifier: node.moduleSpecifier.text,
            directory,
            manifest,
          });
          if (!target) return [];

          const child = collect(target, next);
          return [
            { symbols: reexportSymbols(node, child), files: child.files, cyclic: child.cyclic },
          ];
        });
        const entries = [
          ...(file.endsWith(".svelte") ? [["default", `${file}#default`]] : []),
          ...nodes.flatMap((node) =>
            exportedDeclarationNames(node).map((name) => [name, `${file}#${name}`]),
          ),
          ...branches.flatMap((branch) => branch.symbols),
        ];
        const result = {
          symbols: unambiguousSymbols(entries),
          files: new Set([file, ...branches.flatMap((branch) => [...branch.files])]),
          cyclic: branches.some((branch) => branch.cyclic),
        };
        cache.set(file, result);
        return result;
      };
      const exports = Object.entries(manifest.exports ?? {}).flatMap(([key, value]) => {
        const target = exportTarget(value);
        if (!key.startsWith(".") || key.includes("*") || typeof target !== "string") return [];
        const file = sourcePath(resolve(directory, target));
        if (!file) return [];
        const result = collect(file);
        return result.cyclic ? [] : [{ specifier: manifest.name + key.slice(1), ...result }];
      });
      return exports.map((entry) => [
        entry.specifier,
        {
          ...entry,
          leaves: exports.filter(
            (leaf) =>
              leaf.files.size < entry.files.size &&
              [...leaf.files].every((file) => entry.files.has(file)),
          ),
        },
      ]);
    }),
  );

export const findLeafImports = ({ file, code, index }) => {
  const blocks = file.endsWith(".svelte")
    ? [
        ...code
          .replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, " "))
          .matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g),
      ].map((match) => ({
        code: match[1],
        offset: match.index + match[0].indexOf(">") + 1,
      }))
    : [{ code, offset: 0 }];
  return blocks.flatMap((block) =>
    parse(file, block.code).statements.flatMap((node) => {
      if (!ts.isImportDeclaration(node)) return [];
      const bindings = node.importClause?.namedBindings;
      if (!(bindings && ts.isNamedImports(bindings))) return [];
      const entry = index.get(node.moduleSpecifier.text);
      if (!entry) return [];

      return bindings.elements.flatMap((binding) => {
        const name = binding.propertyName?.text ?? binding.name.text;
        const origin = entry.symbols.get(name);
        if (!origin) return [];
        const [leaf] = entry.leaves
          .filter((candidate) => candidate.symbols.get(name) === origin)
          .sort((left, right) => left.files.size - right.files.size);
        if (!leaf) return [];
        return [
          {
            line: code.slice(0, block.offset + node.getStart()).split("\n").length,
            name,
            from: entry.specifier,
            to: leaf.specifier,
          },
        ];
      });
    }),
  );
};

export const formatLeafImportReport = ({ findings, explicitFiles }) => {
  const visible = explicitFiles ? findings : findings.slice(0, 20);
  const lines = visible.map(
    (finding) =>
      `${finding.file}:${finding.line}: info: ${finding.name} from ${finding.from} is also exported by ${finding.to}, with a smaller static re-export graph. Review side effects before changing imports.`,
  );
  return [
    ...lines,
    `leaf-imports: ${findings.length} symbol suggestion(s); showing ${visible.length}; no files changed.`,
    "Run pnpm lint:imports <file...> to see all suggestions for selected files.",
    "",
  ].join("\n");
};
