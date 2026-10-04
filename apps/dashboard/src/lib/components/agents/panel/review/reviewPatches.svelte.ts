import type { CodingReviewFilePatch } from "@reintersect/effect/codingReview";
import type { ReviewFile, ReviewPatch, ReviewPatchSource, ReviewTransport } from "./types.ts";
import {
  CODING_REVIEW_FILE_PATCH_MAX_BYTES,
  codingReviewPatchBatches,
} from "@reintersect/effect/codingReview";
import { SvelteMap } from "svelte/reactivity";
import { parseReviewPatch } from "./reviewFiles";

interface ReviewPatchLoad {
  readonly source: ReviewPatchSource;
  readonly batch: ReadonlyArray<ReviewFile>;
  readonly signal: AbortSignal;
}

const REQUESTS_IN_FLIGHT = 2;
const NO_FILES: ReadonlyArray<ReviewFile> = [];

const LOADING: ReviewPatch = { kind: "loading" };
const BINARY: ReviewPatch = { kind: "binary" };
const EMPTY: ReviewPatch = { kind: "empty" };
const TOO_LARGE: ReviewPatch = { kind: "tooLarge" };
const NOT_STORED: ReviewPatch = { kind: "notStored" };
const FAILED: ReviewPatch = { kind: "failed" };

const sourceKey = ({ conversationId, scope, commit, repositoryId }: ReviewPatchSource) =>
  [conversationId, repositoryId, scope, commit ?? ""].join("\u001f");

const knownWithoutLoading = (file: ReviewFile) => {
  if (file.binary) return BINARY;
  if (file.bytes > CODING_REVIEW_FILE_PATCH_MAX_BYTES) return TOO_LARGE;
  if (file.lines === 0) return EMPTY;

  return undefined;
};

const patchTarget = ({ path, previousPath }: ReviewFile) =>
  previousPath === undefined ? { path } : { path, previousPath };

const answered = (answer: CodingReviewFilePatch | undefined, cacheKey: string): ReviewPatch => {
  if (answer?.state === "tooLarge") return TOO_LARGE;
  if (answer?.state === "notStored") return NOT_STORED;
  if (answer?.state !== "ready" || answer.patch === null) return FAILED;

  const diff = parseReviewPatch(answer.patch, cacheKey);

  if (diff === undefined) return FAILED;

  return diff.hunks.length === 0 ? EMPTY : { kind: "ready", diff };
};

export class ReviewPatches {
  readonly #transport: ReviewTransport;
  readonly #entries = new SvelteMap<string, ReviewPatch>();
  #source: ReviewPatchSource | undefined;
  #requests = new AbortController();
  #window: ReadonlyArray<ReviewFile> = NO_FILES;
  #wanted: ReadonlyArray<ReviewFile> = NO_FILES;
  #inFlight = 0;

  constructor(transport: ReviewTransport, lifecycle: AbortSignal) {
    this.#transport = transport;
    lifecycle.addEventListener("abort", () => this.#requests.abort(), { once: true });
  }

  get = (file: ReviewFile) =>
    knownWithoutLoading(file) ?? this.#entries.get(this.#key(file, this.#source));

  use = (source: ReviewPatchSource, files: ReadonlyArray<ReviewFile>) => {
    if (this.#source === undefined || sourceKey(source) !== sourceKey(this.#source)) {
      this.clear();
      this.#source = source;
      return;
    }

    const current = new Map(files.map((file) => [file.path, file]));
    const keys = new Set(files.map((file) => this.#key(file, source)));

    for (const [key, patch] of this.#entries) {
      if (!keys.has(key) || patch === FAILED || patch === NOT_STORED) this.#entries.delete(key);
    }

    this.want(this.#window.flatMap((file) => current.get(file.path) ?? []));
  };

  want = (files: ReadonlyArray<ReviewFile>) => {
    this.#window = files;
    this.#wanted = files.filter((file) => this.get(file) === undefined);
    this.#pump();
  };

  retry = () => {
    for (const [key, patch] of this.#entries) if (patch === FAILED) this.#entries.delete(key);

    this.want(this.#window);
  };

  clear = () => {
    this.#requests.abort();
    this.#requests = new AbortController();
    this.#source = undefined;
    this.#window = NO_FILES;
    this.#wanted = NO_FILES;
    this.#inFlight = 0;
    this.#entries.clear();
  };

  #key(file: Pick<ReviewFile, "path" | "hash">, source: ReviewPatchSource | undefined) {
    return source === undefined ? "" : `${sourceKey(source)}\u001f${file.path}\u001f${file.hash}`;
  }

  #pump() {
    const source = this.#source;
    const [batch] = codingReviewPatchBatches(this.#wanted);

    if (source === undefined || batch === undefined) return;
    if (this.#inFlight >= REQUESTS_IN_FLIGHT) return;

    const taken = new Set(batch);
    const requests = this.#requests;

    this.#wanted = this.#wanted.filter((file) => !taken.has(file));
    for (const file of batch) this.#entries.set(this.#key(file, source), LOADING);
    this.#inFlight += 1;
    void this.#load({ source, batch, signal: requests.signal }).finally(() => {
      if (requests !== this.#requests) return;

      this.#inFlight -= 1;
      this.#pump();
    });
    this.#pump();
  }

  async #load({ source, batch, signal }: ReviewPatchLoad) {
    const settle = (key: string, patch: ReviewPatch) => {
      if (this.#source === source && !signal.aborted) this.#entries.set(key, patch);
    };

    try {
      const response = await this.#transport.patches(
        {
          conversationId: source.conversationId,
          scope: source.scope,
          commit: source.commit,
          repositoryId: source.repositoryId,
          files: batch.map(patchTarget),
        },
        signal,
      );
      const answers =
        response._tag === "Patches"
          ? new Map(response.files.map((answer) => [answer.path, answer]))
          : new Map<string, CodingReviewFilePatch>();

      for (const file of batch) {
        const answer = answers.get(file.path);
        const hash = answer?.hash ?? file.hash;
        const patch = answered(answer, `${source.repositoryId}:${file.path}:${hash}`);

        settle(this.#key(file, source), patch);
        if (hash !== file.hash) settle(this.#key({ path: file.path, hash }, source), patch);
      }
    } catch {
      for (const file of batch) settle(this.#key(file, source), FAILED);
    }
  }
}
