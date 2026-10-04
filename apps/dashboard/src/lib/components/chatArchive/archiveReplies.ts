import { Array, Effect } from "effect";

const REPLY_SNIPPET_LENGTH = 140;

export interface ArchiveMessageIdOptions {
  readonly importId: string;
  readonly sourceChannelId: string;
  readonly sourceMessageId: string;
}

const toHex = (digest: ArrayBuffer) =>
  Array.map(Array.fromIterable(new Uint8Array(digest)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

export const archiveMessageId = ({
  importId,
  sourceChannelId,
  sourceMessageId,
}: ArchiveMessageIdOptions) =>
  Effect.promise(() =>
    crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${importId}/${sourceChannelId}/${sourceMessageId}`),
    ),
  ).pipe(Effect.map((digest) => `sam_${toHex(digest)}`));

export const replySnippet = (plainText: string) =>
  plainText.replace(/\s+/g, " ").trim().slice(0, REPLY_SNIPPET_LENGTH);
