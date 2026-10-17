import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { createLeafImportIndex, findLeafImports, formatLeafImportReport } from "./leaf-imports.mjs";

const tracked = [
  ...new Set(
    execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "apps", "packages"],
      {
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      },
    )
      .split("\0")
      .filter((file) => file && existsSync(file) && statSync(file).isFile()),
  ),
];
const manifests = tracked.filter((file) => /^(?:apps|packages)\/[^/]+\/package\.json$/.test(file));
const index = createLeafImportIndex(manifests.map((file) => resolve(file)));
const files = (process.argv.length > 2 ? process.argv.slice(2) : tracked).filter(
  (file) =>
    existsSync(file) &&
    statSync(file).isFile() &&
    /\.(?:[cm]?[jt]sx?|svelte)$/.test(file) &&
    !/\/(?:generated|paraglide|dist)\//.test(file),
);
const findings = files.flatMap((file) =>
  findLeafImports({ file, code: readFileSync(file, "utf8"), index }).map((finding) => ({
    file,
    ...finding,
  })),
);

process.stdout.write(formatLeafImportReport({ findings, explicitFiles: process.argv.length > 2 }));
