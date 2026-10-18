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

const NODE_PLATFORM_UNSUPPORTED = `echo "Can't install node on $(uname -s) $(uname -m): a pinned Node.js installs only on linux or darwin with x64 or arm64" >&2; exit 1`;

const NODE_PLATFORM = [
  "node_os=$(uname -s | tr '[:upper:]' '[:lower:]')",
  `case "$node_os" in linux | darwin) ;; *) ${NODE_PLATFORM_UNSUPPORTED} ;; esac`,
  `case "$(uname -m)" in x86_64 | amd64) node_arch=x64 ;; aarch64 | arm64) node_arch=arm64 ;; *) ${NODE_PLATFORM_UNSUPPORTED} ;; esac`,
].join("; ");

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
  const npmInstall = (packageSpec: string) =>
    `npm install --global --prefix ${shellQuote(prefix)} ${packageSpec}`;
  const npmPackage = (packageName: string) => npmInstall(shellQuote(`${packageName}@${version}`));
  const installations: Readonly<Record<string, string>> = {
    bun: npmPackage("bun"),
    node: `${NODE_PLATFORM}; ${npmInstall(`"node-$node_os-$node_arch"${shellQuote(`@${version}`)}`)}`,
    npm: npmPackage("npm"),
    pnpm: npmPackage("pnpm"),
    python: `uv python install --default --force --install-dir ${shellQuote(`${root}/python`)} ${shellQuote(version)}`,
    uv: `curl -LsSf ${shellQuote(`https://astral.sh/uv/${version}/install.sh`)} | env UV_INSTALL_DIR=${shellQuote(`${prefix}/bin`)} sh`,
    yarn: npmPackage(YARN_CLASSIC_VERSION.test(version) ? "yarn" : "@yarnpkg/cli-dist"),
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
