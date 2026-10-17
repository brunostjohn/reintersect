import { Array } from "effect";
import { shellQuote } from "./codingWorkspaceHelpers";

export const setupVersionMatches = (actual: string, expected: string) => {
  const normalize = (version: string) =>
    version
      .trim()
      .replace(/^(?:Python\s+|uv\s+|v)/i, "")
      .split(/\s+/)[0];
  const normalizedActual = normalize(actual);
  const normalizedExpected = normalize(expected);

  return (
    normalizedActual === normalizedExpected ||
    normalizedActual.startsWith(`${normalizedExpected}.`) ||
    normalizedExpected.startsWith(`${normalizedActual}.`)
  );
};

const YARN_CLASSIC_VERSION = /^1(?:\.|$)/u;

interface ProvisionToolCommandOptions {
  readonly root: string;
  readonly tool: string;
  readonly version: string;
}

export const provisionToolCommand = ({ root, tool, version }: ProvisionToolCommandOptions) => {
  const manager = shellQuote(tool);
  const expected = shellQuote(version);
  const prefix = `${root}/${tool}`;
  const alreadyAvailable = `command -v ${manager} >/dev/null 2>&1 && ${manager} --version 2>/dev/null | sed -e 's/^v//' -e 's/^Python //' -e 's/^uv //' | cut -d ' ' -f 1 | grep -Fxq ${expected}`;
  const npmInstall = (packageName: string) =>
    `npm install --global --prefix ${shellQuote(prefix)} ${shellQuote(`${packageName}@${version}`)}`;
  const installations: Readonly<Record<string, string>> = {
    bun: npmInstall("bun"),
    node: npmInstall("node"),
    npm: npmInstall("npm"),
    pnpm: npmInstall("pnpm"),
    python: `uv python install --default --force --install-dir ${shellQuote(`${root}/python`)} ${shellQuote(version)}`,
    uv: `curl -LsSf ${shellQuote(`https://astral.sh/uv/${version}/install.sh`)} | env UV_INSTALL_DIR=${shellQuote(`${prefix}/bin`)} sh`,
    yarn: npmInstall(YARN_CLASSIC_VERSION.test(version) ? "yarn" : "@yarnpkg/cli-dist"),
  };
  const installation = installations[tool];

  return installation === undefined
    ? undefined
    : `if ${alreadyAvailable}; then exit 0; fi; mkdir -p -- ${shellQuote(`${prefix}/bin`)}; ${installation}`;
};

export const withSystemPackageLock = (command: string) =>
  `sudo flock --close --exclusive /run/lock/reintersect-apt.lock sh -ec ${shellQuote(command)}`;

export const installSystemPackagesCommand = (packages: ReadonlyArray<string>) => {
  const install = `env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends -- ${Array.dedupe(packages).map(shellQuote).join(" ")}`;

  return withSystemPackageLock(`${install} || (apt-get update && ${install})`);
};

export const START_DOCKER_COMMAND = "docker info >/dev/null";
