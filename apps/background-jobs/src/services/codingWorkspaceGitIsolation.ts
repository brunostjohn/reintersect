import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Buffer } from "node:buffer";
import { Array, Effect, Record } from "effect";

export const ISOLATED_GIT = "/usr/bin/git";

const ISOLATED_PATH = "/usr/sbin:/usr/bin:/sbin:/bin";
const GITHUB_GIT_ORIGIN = "https://github.com";

type GitSetting = readonly [key: string, value: string];

export const repositoryGitUrl = (fullName: string) => `${GITHUB_GIT_ORIGIN}/${fullName}.git`;

export const basicAuthorizationHeader = (token: string) =>
  `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`;

const isolationSettings = (url: string, header: string): ReadonlyArray<GitSetting> => [
  ["core.hooksPath", "/dev/null"],
  ["core.fsmonitor", "false"],
  ["core.askPass", ""],
  ["core.alternateRefsCommand", "true"],
  ["credential.helper", ""],
  [`http.${url}.proxy`, ""],
  [`http.${url}.curloptResolve`, ""],
  [`http.${url}.sslVerify`, "true"],
  [`http.${url}.extraheader`, ""],
  [`http.${url}.extraheader`, header],
];

interface IsolatedGitEnvironmentOptions {
  readonly url: string;
  readonly header: string;
  readonly settings?: ReadonlyArray<GitSetting>;
}

export const isolatedGitEnvironment = ({
  url,
  header,
  settings = [],
}: IsolatedGitEnvironmentOptions) => {
  const configured = [...isolationSettings(url, header), ...settings];

  return {
    PATH: ISOLATED_PATH,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_ALLOW_PROTOCOL: "https",
    GIT_CONFIG_COUNT: String(configured.length),
    ...Record.fromEntries(
      Array.flatMap(configured, ([key, value], index) => [
        [`GIT_CONFIG_KEY_${index}`, key] as const,
        [`GIT_CONFIG_VALUE_${index}`, value] as const,
      ]),
    ),
  };
};

interface RunIsolatedGitOptions extends IsolatedGitEnvironmentOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly args: ReadonlyArray<string>;
  readonly cwd?: string;
  readonly timeoutMs?: number;
}

export const runIsolatedGit = Effect.fn("codingWorkspace.runIsolatedGit")(
  ({ sandbox, args, cwd, timeoutMs, ...environment }: RunIsolatedGitOptions) =>
    sandbox.runCommand({
      command: ISOLATED_GIT,
      args,
      cwd,
      environment: isolatedGitEnvironment(environment),
      timeoutMs,
    }),
);
