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
    yarn: npmInstall("@yarnpkg/cli-dist"),
  };
  const installation = installations[tool];

  return installation === undefined
    ? undefined
    : `if ${alreadyAvailable}; then exit 0; fi; mkdir -p -- ${shellQuote(`${prefix}/bin`)}; ${installation}`;
};

export const withSystemPackageLock = (command: string) =>
  `sudo flock --close --exclusive /run/lock/reintersect-apt.lock sh -ec ${shellQuote(command)}`;

export const installSystemPackagesCommand = (packages: ReadonlyArray<string>) =>
  withSystemPackageLock(
    `apt-get update && env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends -- ${Array.dedupe(packages).map(shellQuote).join(" ")}`,
  );

export const GIT_CREDENTIAL_HELPER_COMMAND =
  "git config --global credential.https://github.com.helper '!gh auth git-credential'";

export const START_DOCKER_COMMAND = [
  "if ! command -v docker >/dev/null 2>&1; then",
  withSystemPackageLock(
    "if ! command -v docker >/dev/null 2>&1; then apt-get update && env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends docker.io; fi",
  ),
  "fi",
  `sudo flock --close --exclusive /run/lock/reintersect-docker.lock sh -ec ${shellQuote(
    [
      "if ! docker info >/dev/null 2>&1; then",
      "nohup dockerd >/tmp/reintersect-dockerd.log 2>&1 </dev/null &",
      "for attempt in $(seq 1 30); do",
      "docker info >/dev/null 2>&1 && break",
      "sleep 1",
      "done",
      "fi",
      "docker info >/dev/null",
    ].join("\n"),
  )}`,
].join("\n");
