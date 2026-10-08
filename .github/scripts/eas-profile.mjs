import { appendFileSync, readFileSync } from "node:fs";

const EAS_JSON = new URL("../../apps/mobile/eas.json", import.meta.url);

const [, , name] = process.argv;
const { build, submit } = JSON.parse(readFileSync(EAS_JSON, "utf8"));
const profile = build[name];

if (profile === undefined) {
  process.stdout.write(`::error::apps/mobile/eas.json has no build profile "${name}".\n`);
  process.exit(1);
}

const ios = submit?.[name]?.ios ?? {};
const lines = (entries) => entries.map(([key, value]) => `${key}=${value}\n`).join("");

// biome-ignore lint/suspicious/noUndeclaredEnvVars: GitHub Actions defines this environment file.
appendFileSync(process.env.GITHUB_ENV, lines(Object.entries(profile.env ?? {})));
appendFileSync(
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: GitHub Actions defines this output file.
  process.env.GITHUB_OUTPUT,
  lines([
    ["simulator", profile.ios?.simulator === true],
    ["asc_app_id", ios.ascAppId ?? ""],
    ["groups", (ios.groups ?? []).join(",")],
  ]),
);
