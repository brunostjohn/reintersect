/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const crypto = await import("crypto");

export function generateShortId(seed: string): string {
  // We can just calculate the sha1 of the seed and take the first 8 characters.
  const hash = crypto.createHash("sha1");
  hash.update(seed);
  const digest = hash.digest("hex");
  return digest.slice(0, 8);
}
