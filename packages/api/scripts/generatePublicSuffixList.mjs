import { writeFile } from "node:fs/promises";
import { domainToASCII } from "node:url";
import { Array, Option, Order, pipe } from "effect";

const SOURCE_URL = "https://publicsuffix.org/list/public_suffix_list.dat";

const OUTPUT = new URL("../src/apps/publicSuffixRules.generated.ts", import.meta.url);

const MIN_RULES = 5000;

const RULE_MARKERS = ["*.", "!"];

const LICENSE = [
  "// This Source Code Form is subject to the terms of the Mozilla Public",
  "// License, v. 2.0. If a copy of the MPL was not distributed with this",
  "// file, You can obtain one at https://mozilla.org/MPL/2.0/.",
];

const response = await fetch(SOURCE_URL);

if (!response.ok) throw new Error(`Couldn't download ${SOURCE_URL}: HTTP ${response.status}`);

const lines = (await response.text()).split("\n");

const headerValue = (name) =>
  pipe(
    lines,
    Array.findFirst((line) => line.startsWith(`// ${name}: `)),
    Option.map((line) => line.slice(`// ${name}: `.length).trim()),
    Option.getOrThrowWith(() => new Error(`The list has no ${name} header.`)),
  );

const normalizedRule = (rule) => {
  const marker = RULE_MARKERS.find((prefix) => rule.startsWith(prefix)) ?? "";
  const host = domainToASCII(rule.slice(marker.length));

  return host === "" ? Option.none() : Option.some(`${marker}${host}`);
};

const rules = pipe(
  lines,
  Array.map((line) => line.trim().split(/\s/u)[0] ?? ""),
  Array.filter((rule) => rule !== "" && !rule.startsWith("//")),
  Array.filterMap(normalizedRule),
  Array.dedupe,
  Array.sort(Order.string),
);

if (rules.length < MIN_RULES) {
  throw new Error(`The list has only ${rules.length} rules, expected at least ${MIN_RULES}.`);
}

await writeFile(
  OUTPUT,
  [
    ...LICENSE,
    "",
    `// Source: ${SOURCE_URL}`,
    `// VERSION: ${headerValue("VERSION")}`,
    `// COMMIT: ${headerValue("COMMIT")}`,
    "",
    "export const REINTERSECT_APP_PUBLIC_SUFFIX_RULES = `",
    ...rules,
    "`;",
    "",
  ].join("\n"),
);
