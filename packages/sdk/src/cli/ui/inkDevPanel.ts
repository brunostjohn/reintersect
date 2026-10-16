import type { InkRenderer } from "./ink";
import type { DevState } from "./screens";
import type { DevPanel, Tone } from "./types";
import { Array, Effect, Ref } from "effect";
import { makeLiveStore } from "./ink";
import { buildFailedText } from "./plainText";
import { DEV_DELIVERY_ROWS, DevScreen } from "./screens";

const INITIAL_DEV_STATE: DevState = {
  relay: "starting",
  attempt: 0,
  building: true,
  deliveries: [],
  notices: [],
};

export const inkDevPanel = Effect.fn("cli.ui.devPanel")(function* (ink: InkRenderer) {
  const store = yield* makeLiveStore(INITIAL_DEV_STATE);

  const ids = yield* Ref.make(0);

  yield* ink.mountLive(store, DevScreen);

  const nextId = Ref.updateAndGet(ids, (id) => id + 1);
  const notice = (text: string, tone: Tone) =>
    nextId.pipe(
      Effect.flatMap((id) =>
        store.update((state) => ({ ...state, notices: [...state.notices, { id, text, tone }] })),
      ),
    );

  return {
    building: store.update((state) => ({ ...state, building: true })),
    buildFailed: (messages) =>
      store
        .update((state) => ({ ...state, building: false }))
        .pipe(Effect.zipRight(notice(buildFailedText(messages), "error"))),
    synced: (app, first) =>
      store
        .update((state) => ({ ...state, app, building: false }))
        .pipe(
          Effect.zipRight(
            Effect.when(notice("Synced the manifest and reloaded.", "success"), () => !first),
          ),
          Effect.asVoid,
        ),
    localServer: (origin) => store.update((state) => ({ ...state, origin })),
    relay: (relay) =>
      store.update((state) => ({
        ...state,
        relay,
        attempt: relay === "reconnecting" ? state.attempt + 1 : 0,
      })),
    delivery: (delivery) =>
      nextId.pipe(
        Effect.flatMap((id) =>
          store.update((state) => ({
            ...state,
            deliveries: Array.takeRight(
              [...state.deliveries, { ...delivery, id }],
              DEV_DELIVERY_ROWS,
            ),
          })),
        ),
      ),
    notice,
  } satisfies DevPanel;
});
