#!/usr/bin/env node
import { readFileSync } from "node:fs";

const IGNORE_DIRECTIVE = "whitespace-ignore-next";

const isBlank = (line) => line.trim() === "";
const isYieldAcquisition = (line) => /^\s*const .* = yield\* [A-Z]/.test(line);
const isGuard = (line) => /^\s*if \(.*\) (return|continue|break|throw)\b[^;]*;\s*$/.test(line);
const isDeclarationOpen = (line) => /^\s*(export\s+)?(const|let)\s[^;]*=[^;]*[({[]\s*$/.test(line);

const importEnd = (line) => /["'][^"']*["'];?\s*$/.test(line);
const importBlockEnd = (line) => /\bfrom\s+["'][^"']*["'];?\s*$/.test(line);

function lastImportLine(lines) {
  let last = -1;
  let inImport = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (inImport) {
      if (importBlockEnd(line)) {
        last = i;
        inImport = false;
      }
      continue;
    }
    if (/^\s*import[\s{"']/.test(line)) {
      if (importEnd(line)) last = i;
      else inImport = true;
      continue;
    }
    if (/^\s*\/\//.test(line)) continue;
    if (!isBlank(line) && last >= 0) break;
  }
  return last;
}

function checkFile(path) {
  const source = readFileSync(path, "utf8");
  const lines = source.split("\n");
  const findings = [];
  const ignored = (index) => index > 0 && lines[index - 1].includes(IGNORE_DIRECTIVE);
  const report = (index, rule, message) => {
    if (!ignored(index)) findings.push({ line: index + 1, rule, message });
  };

  for (let i = 1; i < lines.length; i++) {
    if (isBlank(lines[i]) && isBlank(lines[i - 1])) {
      report(i, "R0", "two consecutive blank lines");
    }
  }

  if (path.endsWith(".svelte")) {
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*<script[\s>]/.test(lines[i]) && isBlank(lines[i + 1] ?? "x")) {
        report(i + 1, "R7", "blank line directly after <script>");
      }
      if (/^\s*<\/script>/.test(lines[i]) && i > 0 && isBlank(lines[i - 1])) {
        report(i - 1, "R7", "blank line directly before </script>");
      }
    }
    for (let i = 0; i < lines.length; i++) {
      if (!/\}\s*:\s*\w*Props\w*\s*=\s*\$props\(\)/.test(lines[i])) continue;
      const next = lines[i + 1];
      if (next !== undefined && !isBlank(next) && !/^\s*<\/script>/.test(next)) {
        report(i + 1, "props", "no blank line after the $props() destructure");
      }
    }
  }

  const lastImport = lastImportLine(lines);
  if (lastImport >= 0) {
    const next = lines[lastImport + 1];
    if (
      next !== undefined &&
      !isBlank(next) &&
      !/^\s*import[\s{"']/.test(next) &&
      !/^\s*<\/script>/.test(next)
    ) {
      report(lastImport + 1, "imports", "no blank line after the import block");
    }
  }

  for (let i = 2; i + 2 < lines.length; i++) {
    const inRunOfThree =
      isBlank(lines[i]) &&
      isGuard(lines[i - 1]) &&
      isGuard(lines[i + 1]) &&
      (isGuard(lines[i + 2] ?? "") || isGuard(lines[i - 2] ?? ""));
    if (inRunOfThree) {
      report(i, "R2", "blank line inside a guard run");
    }
  }

  for (let i = 0; i < lines.length; i++) {
    if (!isDeclarationOpen(lines[i])) continue;
    const [indent] = lines[i].match(/^\s*/) ?? [""];
    const closerPattern = new RegExp(`^${indent}[)\\]}]+[;,]?\\s*$`);
    let closer = -1;
    let unsafe = false;
    for (let j = i + 1; j < Math.min(lines.length, i + 100); j++) {
      if (lines[j].includes("`")) {
        unsafe = true;
        break;
      }
      if (closerPattern.test(lines[j])) {
        closer = j;
        break;
      }
    }
    if (unsafe || closer < 0) continue;
    const declaredName = lines[i].match(/^\s*(?:export\s+)?(?:const|let)\s+([\w$]+)\s*=/)?.[1];
    const next = lines[closer + 1];
    if (
      declaredName !== undefined &&
      next !== undefined &&
      !isBlank(next) &&
      !next.includes(declaredName) &&
      new RegExp(`^${indent}(if|for|while)\\b`).test(next)
    ) {
      report(closer + 1, "R3", "no blank line between a multi-line declaration and control flow");
    }
    i = closer;
  }

  for (let i = 0; i < lines.length; i++) {
    if (!isYieldAcquisition(lines[i])) continue;
    let end = i;
    while (end + 1 < lines.length && isYieldAcquisition(lines[end + 1])) end++;
    const runLength = end - i + 1;
    const next = lines[end + 1];
    if (
      runLength >= 2 &&
      next !== undefined &&
      !isBlank(next) &&
      !/^\s*(\}|\))/.test(next) &&
      !next.includes("return")
    ) {
      report(end + 1, "R1", "no blank line after the service-acquisition block");
    }
    i = end;
  }

  return findings;
}

const files = process.argv.slice(2).filter((f) => /\.(ts|svelte)$/.test(f));
if (files.length === 0) {
  console.error("usage: node scripts/check-whitespace.mjs <files...>");
  console.error("no .ts or .svelte files given, so nothing was checked");
  process.exit(2);
}

let total = 0;
for (const file of files) {
  const findings = checkFile(file);
  for (const finding of findings) {
    total++;
    console.log(`${file}:${finding.line} [${finding.rule}] ${finding.message}`);
  }
}

if (total > 0) {
  console.log(`\n${total} whitespace finding(s).`);
  process.exit(1);
}
console.log(`whitespace: clean (${files.length} file(s))`);
