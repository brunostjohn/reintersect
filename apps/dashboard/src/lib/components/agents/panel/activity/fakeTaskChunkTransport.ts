import type {
  ActivityTransports,
  TaskChunkTransport,
  TaskOutputChunk,
  TaskOutputTarget,
} from "./types.ts";
import { outputStreamKey } from "./activityRows";

export type FakeChunkScript<C> =
  | { readonly kind: "chunks"; readonly chunks: ReadonlyArray<C>; readonly everyMs?: number }
  | { readonly kind: "failed" }
  | { readonly kind: "missing" }
  | { readonly kind: "pending" };

export interface FakeActivityScripts {
  readonly output?: Readonly<Record<string, FakeChunkScript<TaskOutputChunk>>>;
}

export const fakeChunkTransport =
  <C>(script: FakeChunkScript<C>): TaskChunkTransport<C> =>
  (callbacks) => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const started = new Set<"started">();

    const play = () => {
      if (script.kind === "failed") return callbacks.onFailed();
      if (script.kind === "missing") return callbacks.onMissing();
      if (script.kind === "pending") return;

      const { chunks, everyMs } = script;

      if (everyMs === undefined) {
        callbacks.onChunks(chunks);
        callbacks.onRead();
        return;
      }

      callbacks.onRead();
      chunks.forEach((chunk, index) => {
        timers.add(setTimeout(() => callbacks.onChunks([chunk]), everyMs * (index + 1)));
      });
    };

    return {
      follow: () => {
        if (started.has("started")) return;

        started.add("started");
        play();
      },
      stop: () => {
        for (const timer of timers) clearTimeout(timer);
      },
    };
  };

export const fakeActivityTransports = ({
  output = {},
}: FakeActivityScripts): ActivityTransports => ({
  output: (target: TaskOutputTarget) =>
    fakeChunkTransport(output[outputStreamKey(target)] ?? { kind: "chunks", chunks: [] }),
});
