import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  choosePackageManager,
  commandText,
  DEFAULT_PNPM_VERSION,
  detectPackageManager,
  pnpmVersionOf,
  reintersectCommand,
  runScriptCommand,
} from "./packageManager";

describe("detectPackageManager", () => {
  it.each([
    ["pnpm/11.15.1 npm/? node/v24.9.0 darwin arm64", "pnpm", "11.15.1"],
    ["bun/1.3.12 npm/? node/v24.3.0 darwin arm64", "bun", "1.3.12"],
    ["npm/11.6.0 node/v24.9.0 darwin arm64 workspaces/false", "npm", "11.6.0"],
  ])("reads %s", (agent, name, version) => {
    expect(detectPackageManager(Option.some(agent))).toEqual({
      name,
      version: Option.some(version),
    });
  });

  it.each([
    ["yarn", Option.some("yarn/1.22.22 npm/? node/v24.9.0 darwin arm64")],
    ["no user agent", Option.none()],
  ])("falls back to npm for %s", (_label, agent) => {
    expect(detectPackageManager(agent)).toEqual({ name: "npm", version: Option.none() });
  });
});

describe("choosePackageManager", () => {
  const detected = { name: "pnpm", version: Option.some("10.4.0") } as const;

  it("keeps the detected version when the choice matches", () => {
    expect(choosePackageManager(detected, "pnpm")).toBe(detected);
  });

  it("drops the version for another package manager", () => {
    expect(choosePackageManager(detected, "bun")).toEqual({ name: "bun", version: Option.none() });
    expect(pnpmVersionOf(choosePackageManager(detected, "npm"))).toBe(DEFAULT_PNPM_VERSION);
  });
});

describe("commands", () => {
  it.each([
    ["npm", "npm run deploy", "npx reintersect login"],
    ["pnpm", "pnpm run deploy", "pnpm exec reintersect login"],
    ["bun", "bun run deploy", "bunx reintersect login"],
  ] as const)("spells %s commands", (name, deploy, login) => {
    expect(commandText(runScriptCommand(name, "deploy"))).toBe(deploy);
    expect(commandText(reintersectCommand(name, ["login"]))).toBe(login);
  });
});
