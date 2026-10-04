import type { ArchiveMessage } from "./archiveGrouping";
import { getContext, setContext } from "svelte";

const ARCHIVE_MESSAGE_INDEX_CTX_KEY = "chatArchiveMessageIndex";

interface ArchiveMessageSource {
  readonly sourceChannelId: string;
  readonly sourceMessageId: string;
}

const sourceKey = ({ sourceChannelId, sourceMessageId }: ArchiveMessageSource) =>
  `${sourceChannelId}/${sourceMessageId}`;

class ArchiveMessageIndex {
  #rows = $state.raw<() => ReadonlyArray<ArchiveMessage>>(() => []);
  readonly #parent: ArchiveMessageIndex | undefined;

  readonly #bySource = $derived(new Map(this.#rows().map((row) => [sourceKey(row), row])));

  constructor(rows: () => ReadonlyArray<ArchiveMessage>, parent: ArchiveMessageIndex | undefined) {
    this.#rows = rows;
    this.#parent = parent;
  }

  find(source: ArchiveMessageSource): ArchiveMessage | undefined {
    return this.#bySource.get(sourceKey(source)) ?? this.#parent?.find(source);
  }
}

export const useArchiveMessageIndex = () =>
  getContext<ArchiveMessageIndex | undefined>(ARCHIVE_MESSAGE_INDEX_CTX_KEY);

export const provideArchiveMessageIndex = (rows: () => ReadonlyArray<ArchiveMessage>) =>
  setContext(
    ARCHIVE_MESSAGE_INDEX_CTX_KEY,
    new ArchiveMessageIndex(rows, useArchiveMessageIndex()),
  );
