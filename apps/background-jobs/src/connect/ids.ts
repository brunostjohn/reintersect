import { createHash } from "node:crypto";

const DETERMINISTIC_ID_BODY_LENGTH = 23;

const DETERMINISTIC_ID_LETTERS = "abcdefghijklmnopqrstuvwxyz";

export const deterministicConnectId = (seed: string) => {
  const hash = createHash("sha256").update(seed).digest("hex");
  const letter = DETERMINISTIC_ID_LETTERS.charAt(
    Number.parseInt(hash.slice(0, 2), 16) % DETERMINISTIC_ID_LETTERS.length,
  );
  const body = BigInt(`0x${hash}`).toString(36).padStart(DETERMINISTIC_ID_BODY_LENGTH, "0");

  return `${letter}${body.slice(0, DETERMINISTIC_ID_BODY_LENGTH)}`;
};
