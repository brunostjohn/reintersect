import { createHash } from "node:crypto";

const CUID_BODY_LENGTH = 24;

export const seedCuid = (key: string) => {
  const digest = createHash("sha256").update(key).digest("hex");

  return `c${BigInt(`0x${digest}`).toString(36).slice(0, CUID_BODY_LENGTH)}`;
};
