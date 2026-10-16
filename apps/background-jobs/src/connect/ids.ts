import { createHash } from "node:crypto";
import { INTEGRATION_BLOCK_MIRROR_PREFIX } from "@reintersect/tiptap/isomorphic";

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

export interface IntegrationBlockMirrorIdOptions {
  readonly originBlockId: string;
  readonly targetPeerId: string;
}

export const integrationBlockMirrorId = ({
  originBlockId,
  targetPeerId,
}: IntegrationBlockMirrorIdOptions) =>
  `${INTEGRATION_BLOCK_MIRROR_PREFIX}${deterministicConnectId(`connect-block-mirror:${originBlockId}:${targetPeerId}`)}`;
