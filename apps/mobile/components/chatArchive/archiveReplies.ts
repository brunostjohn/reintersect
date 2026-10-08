import type { ArchiveMessageIdOptions, ArchiveMessageSource } from "./types";
import { Effect } from "effect";
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";

const REPLY_SNIPPET_LENGTH = 140;

export const archiveMessageId = ({
  importId,
  sourceChannelId,
  sourceMessageId,
}: ArchiveMessageIdOptions) =>
  Effect.promise(() =>
    digestStringAsync(
      CryptoDigestAlgorithm.SHA256,
      `${importId}/${sourceChannelId}/${sourceMessageId}`,
    ),
  ).pipe(Effect.map((digest) => `sam_${digest}`));

export const archiveSourceKey = ({ sourceChannelId, sourceMessageId }: ArchiveMessageSource) =>
  `${sourceChannelId}/${sourceMessageId}`;

export const replySnippet = (plainText: string) =>
  plainText.replace(/\s+/g, " ").trim().slice(0, REPLY_SNIPPET_LENGTH);
