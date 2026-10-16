import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const docsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sdkRoot = path.resolve(docsRoot, "../packages/sdk");
const ts = createRequire(path.join(sdkRoot, "package.json"))("typescript");

const FENCE = /```(?:tsx?|jsx?|typescript)[^\n]*\n([\s\S]*?)```/g;
const IMPORT = /import\s+(type\s+)?\{([^}]*)\}\s+from\s+"(@reintersect\/sdk(?:\/[a-z/-]+)?)"/g;

const mdxFiles = async (directory) => {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries
      .filter((entry) => !entry.name.startsWith(".") && entry.name !== "node_modules")
      .map((entry) => {
        const full = path.join(directory, entry.name);

        if (entry.isDirectory()) return mdxFiles(full);
        return entry.name.endsWith(".mdx") ? [full] : [];
      }),
  );

  return nested.flat();
};

const importedNames = (specifiers) =>
  specifiers
    .split(",")
    .map((part) => part.trim().replace(/^type\s+/, ""))
    .filter((part) => part.length > 0)
    .map((part) => part.split(/\s+as\s+/)[0].trim());

const collectImports = async () => {
  const files = await mdxFiles(docsRoot);
  const found = [];

  for (const file of files) {
    const text = await readFile(file, "utf8");

    for (const fence of text.matchAll(FENCE)) {
      for (const match of fence[1].matchAll(IMPORT)) {
        for (const name of importedNames(match[2])) {
          found.push({ file: path.relative(docsRoot, file), entry: match[3], name });
        }
      }
    }
  }

  return found;
};

const sdkEntries = () => {
  const configPath = path.join(sdkRoot, "tsconfig.json");
  const parsed = ts.getParsedCommandLineOfConfigFile(
    configPath,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
      },
    },
  );
  const entries = Object.entries(parsed.options.paths ?? {})
    .filter(([specifier]) => specifier.startsWith("@reintersect/sdk"))
    .map(([specifier, [target]]) => [specifier, path.resolve(sdkRoot, target)]);

  return { options: parsed.options, entries: new Map(entries) };
};

const exportsByEntry = ({ options, entries }) => {
  const program = ts.createProgram({ rootNames: [...entries.values()], options });
  const checker = program.getTypeChecker();

  return new Map(
    [...entries].map(([specifier, file]) => {
      const source = program.getSourceFile(file);
      const symbol = source === undefined ? undefined : checker.getSymbolAtLocation(source);
      const names =
        symbol === undefined ? [] : checker.getExportsOfModule(symbol).map(({ name }) => name);

      return [specifier, new Set(names)];
    }),
  );
};

const imports = await collectImports();
const exported = exportsByEntry(sdkEntries());
const problems = imports.filter(({ entry, name }) => !exported.get(entry)?.has(name));

for (const { file, entry, name } of problems) {
  const known = exported.has(entry) ? `has no export "${name}"` : "is not an SDK entry point";

  console.error(`${file}: "${entry}" ${known}`);
}

if (problems.length > 0) {
  console.error(`\n${problems.length} documented import(s) do not match @reintersect/sdk.`);
  process.exit(1);
}

console.log(`Checked ${imports.length} @reintersect/sdk imports in the docs: all resolve.`);
