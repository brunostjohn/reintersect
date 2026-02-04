/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { readFile } = await import("fs/promises");
const { parse } = await import("yaml");
const zeroVersion = (
  await readFile("../../pnpm-workspace.yaml", "utf-8").then(
    (yaml) => parse(yaml).catalog["@rocicorp/zero"],
  )
)
  .toString()
  .trim();

export { zeroVersion };
