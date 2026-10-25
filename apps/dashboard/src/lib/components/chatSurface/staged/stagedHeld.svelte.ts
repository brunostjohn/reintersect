import type { ChatUpload } from "$lib/components/circleChat/composer/chatUpload.svelte";
import type { StagedEntry, StagedProgressEvent, StagedTarget, StagedTileUpload } from "./types";
import { Array } from "effect";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { StagedHandoffs } from "./stagedHandoffs.svelte";
import { isEntryUploaded, isFileReady, waitsInQueue } from "./stagedQueue";
import { hasFailedFiles, isUploadSettled } from "./stagedUploads";

export type StagedOwner = "worker" | "page";

export interface HeldEntry {
  readonly entry: StagedEntry;
  readonly uploads: ReadonlyArray<ChatUpload>;
  readonly volatile: boolean;
  readonly owner: StagedOwner;
}

export interface StagedHeldOptions {
  readonly preload: (target: StagedTarget) => () => void;
}

const isPageVideo = (upload: ChatUpload) => upload.kind === "video" && !isUploadSettled(upload);

export class StagedHeld {
  readonly #preload: (target: StagedTarget) => () => void;
  readonly #entries = new SvelteMap<string, HeldEntry>();
  readonly #publishing = new SvelteSet<string>();
  readonly #published = new SvelteSet<string>();
  readonly #progress = new SvelteMap<string, ReadonlyMap<string, number>>();
  readonly #handoffs = new StagedHandoffs();
  readonly #destinations = new Map<string, () => void>();
  readonly #all = $derived(Array.map([...this.#entries.values()], ({ entry }) => entry));
  readonly #pending = $derived(Array.filter(this.#all, ({ state }) => state === "pending"));
  readonly #failed = $derived(Array.some(this.#all, ({ state }) => state === "failed"));
  readonly #unsaved = $derived(
    Array.some(
      [...this.#entries.values()],
      ({ entry, volatile }) => volatile && entry.state !== "pending",
    ),
  );
  readonly #uploadingOnPage = $derived(
    Array.some(
      [...this.#entries.values()],
      ({ entry, uploads }) => entry.state === "pending" && Array.some(uploads, isPageVideo),
    ),
  );

  constructor({ preload }: StagedHeldOptions) {
    this.#preload = preload;
  }

  get entries() {
    return this.#all;
  }

  get pending() {
    return this.#pending;
  }

  get hasPending() {
    return this.#pending.length > 0;
  }

  get hasFailed() {
    return this.#failed;
  }

  get uploadingOnPage() {
    return this.#uploadingOnPage;
  }

  get hasUnsaved() {
    return this.#unsaved;
  }

  values = () => this.#entries.values();

  get = (messageId: string) => this.#entries.get(messageId);

  has = (messageId: string) => this.#entries.has(messageId);

  uploads = (messageId: string) => this.#entries.get(messageId)?.uploads ?? [];

  hold = (held: HeldEntry) => {
    const { messageId, target } = held.entry;

    this.#entries.set(messageId, held);
    if (!this.#destinations.has(messageId))
      this.#destinations.set(messageId, this.#preload(target));
  };

  snapshot = (messageId: string, entry: StagedEntry) => this.#change(messageId, { entry });

  setOwner = (messageId: string, owner: StagedOwner) => this.#change(messageId, { owner });

  setVolatile = (messageId: string, volatile: boolean) => this.#change(messageId, { volatile });

  confirm = (messageId: string, confirmedAt: number) => {
    const held = this.#entries.get(messageId);

    if (held !== undefined) this.#change(messageId, { entry: { ...held.entry, confirmedAt } });
  };

  progress = ({ messageId, localId, progress }: StagedProgressEvent) => {
    this.#progress.set(
      messageId,
      new Map([...(this.#progress.get(messageId) ?? []), [localId, progress]]),
    );
  };

  restart = (held: HeldEntry) => {
    this.#progress.delete(held.entry.messageId);
    this.hold(held);
  };

  forget = (messageId: string) => {
    this.#entries.delete(messageId);
    this.#publishing.delete(messageId);
    this.#progress.delete(messageId);
    this.#handoffs.cancel(messageId);
    this.#release(messageId);
  };

  markGone = (messageId: string) => {
    const held = this.#entries.get(messageId);

    this.settlePublish(messageId);
    this.#progress.delete(messageId);
    if (held !== undefined) {
      this.#entries.set(messageId, {
        ...held,
        entry: { ...held.entry, state: "gone" },
        uploads: [],
      });
    }
  };

  beginPublish = (messageId: string) => {
    this.#publishing.add(messageId);
    this.#handoffs.begin(messageId);
  };

  settlePublish = (messageId: string) => {
    this.#publishing.delete(messageId);
    this.#handoffs.cancel(messageId);
    this.#release(messageId);
  };

  published = (messageId: string) => {
    const uploads = this.uploads(messageId);

    this.#entries.delete(messageId);
    this.#publishing.delete(messageId);
    this.#published.add(messageId);
    this.#progress.delete(messageId);
    this.#release(messageId);
    this.#handoffs.begin(messageId);
    this.#handoffs.applied(messageId);
    this.#handoffs.retire(messageId, uploads);
  };

  isPublishing = (messageId: string) =>
    this.#publishing.has(messageId) || this.#handoffs.has(messageId);

  isHandingOff = (messageId: string) => this.#handoffs.has(messageId);

  notePublished = (messageIds: ReadonlyArray<string>) => {
    for (const messageId of messageIds) this.#published.add(messageId);
  };

  wasPublished = (messageId: string) => this.#published.has(messageId);

  isQueued = (messageId: string) => {
    const held = this.#entries.get(messageId);

    return (
      held !== undefined &&
      held.entry.state === "pending" &&
      isEntryUploaded(held.entry) &&
      waitsInQueue(held.entry, this.#all)
    );
  };

  isFailed = (messageId: string) => {
    const held = this.#entries.get(messageId);

    return held !== undefined && held.entry.state === "failed" && hasFailedFiles(held.entry);
  };

  attachment = (messageId: string, localId: string): StagedTileUpload | undefined => {
    const held = this.#entries.get(messageId);
    const uploads = held?.uploads ?? this.#handoffs.uploads(messageId) ?? [];
    const upload = uploads.find((candidate) => candidate.localId === localId);
    const progress = this.#progress.get(messageId)?.get(localId);

    if (upload === undefined) {
      return progress === undefined ? undefined : { status: "uploading", progress };
    }

    const file = held?.entry.files.find((candidate) => candidate.localId === localId);
    const { attachment } = upload;

    if (file === undefined || isFileReady(file)) {
      return { ...attachment, status: "uploaded", progress: 100 };
    }

    return progress === undefined ? attachment : { ...attachment, status: "uploading", progress };
  };

  clear = () => {
    for (const messageId of [...this.#destinations.keys()]) this.#release(messageId);
    this.#entries.clear();
    this.#publishing.clear();
    this.#published.clear();
    this.#progress.clear();
    this.#handoffs.clear();
  };

  #change(messageId: string, change: Partial<HeldEntry>) {
    const held = this.#entries.get(messageId);

    if (held !== undefined) this.#entries.set(messageId, { ...held, ...change });
  }

  #release(messageId: string) {
    this.#destinations.get(messageId)?.();
    this.#destinations.delete(messageId);
  }
}
