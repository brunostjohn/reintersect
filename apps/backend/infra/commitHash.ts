/* eslint-disable */
/// <reference path="../.sst/platform/config.d.ts" />

const { execSync } = await import("child_process");

const commitHash = execSync("git rev-parse HEAD").toString().trim();

export { commitHash };
