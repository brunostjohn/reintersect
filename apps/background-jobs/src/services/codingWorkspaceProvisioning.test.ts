import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import {
  repositoryToolchainRoot,
  shellQuote,
  withRepositoryToolchain,
} from "./codingWorkspaceHelpers";
import {
  installSystemPackagesCommand,
  provisionToolCommand,
  START_DOCKER_COMMAND,
} from "./codingWorkspaceProvisioning";

const executable = (directory: string, name: string, content: string) => {
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, name), `#!/bin/sh\n${content}\n`, { mode: 0o755 });
};

interface FakePlatform {
  readonly system: string;
  readonly machine: string;
}

const provisionNodeOn = ({ system, machine }: FakePlatform) => {
  const root = mkdtempSync(join(tmpdir(), "coding-provision-node-"));
  const bootstrap = join(root, "bootstrap");

  try {
    executable(bootstrap, "npm", 'printf "%s\\n" "$@"');
    executable(bootstrap, "uname", `case "$1" in -m) echo ${machine} ;; *) echo ${system} ;; esac`);
    const command = provisionToolCommand({ root, tool: "node", version: "1234.5.6" });
    const result = spawnSync(
      "sh",
      ["-ec", `export PATH=${shellQuote(bootstrap)}:$PATH; ${command}`],
      {
        encoding: "utf8",
      },
    );

    return { prefix: join(root, "node"), ...result };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

describe("coding workspace provisioning commands", () => {
  it("uses disjoint installation trees for concurrent npm tool installs", () => {
    const root = mkdtempSync(join(tmpdir(), "coding-provision-"));

    try {
      executable(join(root, "bootstrap"), "npm", 'printf "%s\\n" "$@"');
      const commands = ["bun", "pnpm", "yarn"].map((tool) => {
        const command = provisionToolCommand({ root, tool, version: "1234.5.6" });
        expect(command).toBeDefined();

        return `(${command}) > ${shellQuote(join(root, `${tool}.result`))} & ${tool}_pid=$!`;
      });
      const output = execFileSync(
        "sh",
        [
          "-ec",
          [
            `export PATH=${shellQuote(join(root, "bootstrap"))}:$PATH`,
            ...commands,
            'wait "$bun_pid"; wait "$pnpm_pid"; wait "$yarn_pid"',
            `cat ${shellQuote(join(root, "bun.result"))} ${shellQuote(join(root, "pnpm.result"))} ${shellQuote(join(root, "yarn.result"))}`,
          ].join("\n"),
        ],
        { encoding: "utf8" },
      );

      expect(output).toBe(
        ["bun", "pnpm", "yarn"]
          .map((tool) =>
            [
              "install",
              "--global",
              "--prefix",
              join(root, tool),
              `${tool === "yarn" ? "@yarnpkg/cli-dist" : tool}@1234.5.6`,
              "",
            ].join("\n"),
          )
          .join(""),
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.each([
    ["1.22.22", "yarn@1.22.22"],
    ["1", "yarn@1"],
    ["4.5.0", "@yarnpkg/cli-dist@4.5.0"],
  ])("installs Yarn %s from %s", (version, installed) => {
    const command = provisionToolCommand({ root: "/toolchain", tool: "yarn", version });

    expect(command).toContain(`--prefix ${shellQuote("/toolchain/yarn")} ${shellQuote(installed)}`);
  });

  it.each([
    ["Linux", "x86_64", "node-linux-x64@1234.5.6"],
    ["Linux", "amd64", "node-linux-x64@1234.5.6"],
    ["Linux", "aarch64", "node-linux-arm64@1234.5.6"],
    ["Darwin", "arm64", "node-darwin-arm64@1234.5.6"],
  ])("installs node on %s %s from the platform package %s", (system, machine, installed) => {
    const { prefix, status, stdout } = provisionNodeOn({ system, machine });

    expect(status).toBe(0);
    expect(stdout).toBe(["install", "--global", "--prefix", prefix, installed, ""].join("\n"));
  });

  it.each([
    ["Linux", "riscv64"],
    ["FreeBSD", "x86_64"],
  ])("refuses to guess a node package on %s %s", (system, machine) => {
    const { status, stdout, stderr } = provisionNodeOn({ system, machine });

    expect(status).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toContain(`Can't install node on ${system} ${machine}`);
  });

  it("prioritizes isolated tools and preserves existing installations and custom binaries", () => {
    const root = mkdtempSync(join(tmpdir(), "coding-provision-path-"));

    try {
      executable(join(root, "node/bin"), "node", "echo isolated-node");
      executable(join(root, "npm/bin"), "npm", "echo isolated-npm");
      executable(join(root, "bin"), "node", "echo previous-node");
      executable(join(root, "bin"), "bun", "echo previous-bun");
      executable(join(root, "bin"), "custom-tool", "echo custom");
      const command = withRepositoryToolchain(
        "repository",
        'node; npm; bun; custom-tool; printf "%s\\n" "$UV_PYTHON_BIN_DIR"',
      ).replaceAll(repositoryToolchainRoot("repository"), root);

      expect(execFileSync("sh", ["-ec", command], { encoding: "utf8" })).toBe(
        `isolated-node\nisolated-npm\nprevious-bun\ncustom\n${root}/python/bin\n`,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("does not reinstall an already available exact version", () => {
    const root = mkdtempSync(join(tmpdir(), "coding-provision-reuse-"));

    try {
      executable(join(root, "bin"), "pnpm", "echo 10.2.3");
      executable(join(root, "bin"), "npm", "exit 91");
      const command = provisionToolCommand({ root, tool: "pnpm", version: "10.2.3" });

      expect(
        execFileSync("sh", ["-ec", `export PATH=${shellQuote(`${root}/bin`)}:$PATH; ${command}`], {
          encoding: "utf8",
        }),
      ).toBe("");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("installs against the warm image index and refreshes it only after a failure", () => {
    const command = installSystemPackagesCommand(["ripgrep", "libfoo=1.2", "ripgrep"]);
    execFileSync("sh", ["-n", "-c", command]);

    expect(command.match(/ripgrep/g)).toHaveLength(2);
    expect(command.match(/apt-get update/g)).toHaveLength(1);
    expect(command).toContain("flock --close --exclusive /run/lock/reintersect-apt.lock");
    expect(command).toContain("|| (apt-get update && env DEBIAN_FRONTEND=noninteractive apt-get");
    expect(command.indexOf("apt-get install")).toBeLessThan(command.indexOf("apt-get update"));
  });

  it("assumes the sandbox already booted when a repository setup needs Docker", () => {
    execFileSync("sh", ["-n", "-c", START_DOCKER_COMMAND]);

    expect(START_DOCKER_COMMAND).toBe("docker info >/dev/null");
  });
});
