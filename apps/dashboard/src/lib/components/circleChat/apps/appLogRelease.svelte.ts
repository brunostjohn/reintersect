import { Array, Option } from "effect";
import { untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";

export interface AppLogReleaseRow {
  readonly id: string;
  readonly postId: string;
  readonly post?: { readonly promotedAt?: number | null } | null | undefined;
}

interface AppLogReleaseInput {
  readonly rows: ReadonlyArray<AppLogReleaseRow>;
  readonly settled: (postId: string) => boolean;
}

const NOTHING_HELD: ReadonlySet<string> = new Set();

export const isMovedThread = ({ post }: AppLogReleaseRow) => post?.promotedAt != null;

export const movedThreadIds = (rows: ReadonlyArray<AppLogReleaseRow>) =>
  Array.dedupe(
    Array.filterMap(rows, (row) => (isMovedThread(row) ? Option.some(row.postId) : Option.none())),
  );

export class AppLogRelease {
  readonly #released = new SvelteSet<string>();
  readonly #held: ReadonlySet<string>;

  constructor(input: () => AppLogReleaseInput) {
    const arrived = $derived(Array.filter(input().rows, ({ id }) => !this.#released.has(id)));
    const ready = $derived(
      Array.every(arrived, (row) => !isMovedThread(row) || input().settled(row.postId)),
    );

    this.#held = $derived(ready ? NOTHING_HELD : new Set(Array.map(arrived, ({ id }) => id)));

    $effect(() => {
      if (!ready) return;

      const fresh = arrived;
      const loaded = new Set(Array.map(input().rows, ({ id }) => id));

      untrack(() => {
        for (const { id } of fresh) this.#released.add(id);
        for (const id of [...this.#released]) if (!loaded.has(id)) this.#released.delete(id);
      });
    });
  }

  get held() {
    return this.#held;
  }
}
