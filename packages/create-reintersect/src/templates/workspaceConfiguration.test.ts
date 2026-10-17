import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  WORKSPACE_PACKAGE_MANAGERS,
  WORKSPACE_YARN_CLASSIC_VERSION,
  workspaceConfiguration,
} from "./workspaceConfiguration";

describe("workspaceConfiguration", () => {
  it("installs an npm project from its lockfile with node alone", () => {
    expect(
      workspaceConfiguration({ packageManager: "npm", packageManagerPinned: false }),
    ).toBe(`version = 1

[toolchain]
tools = ["node"]

[workspace]
init = [
  { command = "npm ci", requires = { tools = ["node"] } },
]
`);
  });

  it("keeps the pnpm store inside the project, ignored by git, and caches it on the lockfile", () => {
    expect(
      workspaceConfiguration({ packageManager: "pnpm", packageManagerPinned: true }),
    ).toBe(`version = 1

[toolchain]
tools = ["node", "pnpm"]
setup = [
  "pnpm config set --location=global store-dir .pnpm-store",
  "mkdir -p .pnpm-store && echo '*' > .pnpm-store/.gitignore",
]

[workspace]
init = [
  { command = "pnpm install --frozen-lockfile", requires = { tools = ["node", "pnpm"] } },
]

[[cache]]
name = "pnpm-store"
paths = [".pnpm-store"]
key_files = ["pnpm-lock.yaml"]
`);
  });

  it.each([
    ["bun", "bun install --frozen-lockfile"],
    ["yarn", "yarn install --frozen-lockfile"],
  ] as const)("installs a %s project from its lockfile", (packageManager, install) => {
    const configuration = workspaceConfiguration({ packageManager, packageManagerPinned: true });

    expect(configuration).toContain(`tools = ["node", "${packageManager}"]`);
    expect(configuration).toContain(`command = "${install}"`);
    expect(configuration).not.toContain("[[cache]]");
  });

  it("pins Yarn classic when the project pins no Yarn, because the sandbox image has none", () => {
    expect(
      workspaceConfiguration({ packageManager: "yarn", packageManagerPinned: false }),
    ).toBe(`version = 1

[toolchain]
tools = ["node", "yarn"]

[toolchain.versions]
yarn = "${WORKSPACE_YARN_CLASSIC_VERSION}"

[workspace]
init = [
  { command = "yarn install --frozen-lockfile", requires = { tools = ["node", "yarn"] } },
]
`);
  });

  it("leaves tool versions to the project's own pins", () => {
    Array.forEach(WORKSPACE_PACKAGE_MANAGERS, (packageManager) =>
      expect(workspaceConfiguration({ packageManager, packageManagerPinned: true })).not.toContain(
        "[toolchain.versions]",
      ),
    );
  });

  it.each(["npm", "pnpm", "bun"] as const)(
    "adds no versions for %s, which the sandbox image provides, even without a pin",
    (packageManager) => {
      expect(workspaceConfiguration({ packageManager, packageManagerPinned: false })).not.toContain(
        "[toolchain.versions]",
      );
    },
  );
});
