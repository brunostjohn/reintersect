import type { AwarenessEntry } from "#collab/owner/awarenessTypes";
import { Array } from "effect";
import { createEncoder, toUint8Array, writeVarString, writeVarUint } from "lib0/encoding";

const FNV_OFFSET_BASIS = 0x81_1c_9d_c5;

const FNV_PRIME = 0x01_00_01_93;

const CLIENT_ID_SEPARATOR = "\n";

const AGENT_CLIENT_SEED = "agent";

const UTF8 = new TextEncoder();

export const REMOVED_AWARENESS_JSON = "null";

interface MirrorClientIdOptions {
  readonly sourceRoom: string;
  readonly sourceClientId: number;
  readonly targetRoom: string;
}

interface AgentClientIdOptions {
  readonly streamId: string;
  readonly targetRoom: string;
}

export const fnv32 = (input: string) =>
  Array.reduce(
    UTF8.encode(input),
    FNV_OFFSET_BASIS,
    // biome-ignore lint/suspicious/noBitwiseOperators: FNV-1a mixes unsigned 32-bit words
    (hash, byte) => Math.imul(hash ^ byte, FNV_PRIME) >>> 0,
  );

export const mirrorClientId = ({ sourceRoom, sourceClientId, targetRoom }: MirrorClientIdOptions) =>
  fnv32([sourceRoom, String(sourceClientId), targetRoom].join(CLIENT_ID_SEPARATOR));

export const agentClientId = ({ streamId, targetRoom }: AgentClientIdOptions) =>
  fnv32([AGENT_CLIENT_SEED, streamId, targetRoom].join(CLIENT_ID_SEPARATOR));

export const encodeAwarenessEntries = (entries: ReadonlyArray<AwarenessEntry>) => {
  const encoder = createEncoder();

  writeVarUint(encoder, entries.length);
  Array.forEach(entries, ({ clientId, clock, json }) => {
    writeVarUint(encoder, clientId);
    writeVarUint(encoder, clock);
    writeVarString(encoder, json);
  });

  return toUint8Array(encoder);
};
