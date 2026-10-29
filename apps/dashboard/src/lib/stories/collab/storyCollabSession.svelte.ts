import type { HocuspocusProvider, onUnsyncedChangesParameters } from "@hocuspocus/provider";
import type { StoryViewSnapshot } from "@reintersect/backend/client";
import type { AwarenessState } from "@reintersect/hocuspocus-svelte";
import type { Editor, JSONContent } from "@tiptap/core";
import { Duration, Effect, Fiber, Option } from "effect";
import { untrack } from "svelte";
import { API_URL } from "$lib/constants";
import { ReintersectClientRuntime, type StoriesCollabRPCClient } from "$lib/effect";
import {
  nextStoryCollabState,
  StoryCollabEvent,
  StoryCollabState,
  storyCollabBlanked,
  storyCollabRoom,
} from "./storyCollabState";
import { storyRoomReason } from "./storyRoomMessage";
import { storyJsonContent, storyRefreshOutcome } from "./storySnapshot";
import { storyTicketOutcome } from "./storyTicket";

export const STORY_ROOM_FLUSH_TIMEOUT = Duration.seconds(2);

export const STORY_COLLAB_URL = `${API_URL.replace(/^http/u, "ws")}/collab`;

export interface StoryRoomBinding {
  readonly provider: HocuspocusProvider;
  readonly awareness: ReadonlyArray<AwarenessState<object>>;
}

export interface StoryProjectionHandle {
  readonly reload: () => void;
  readonly write: (snapshot: StoryViewSnapshot) => void;
}

interface StoryCollabSessionOptions {
  readonly storyId: string;
  readonly snapshotRoom: () => string | null | undefined;
  readonly projection: StoryProjectionHandle;
}

const flushed = (provider: HocuspocusProvider | null) =>
  provider === null || !provider.hasUnsyncedChanges
    ? Effect.void
    : Effect.async<void>((resume) => {
        const settle = ({ number }: onUnsyncedChangesParameters) => {
          if (number === 0) resume(Effect.void);
        };

        provider.on("unsyncedChanges", settle);

        return Effect.sync(() => provider.off("unsyncedChanges", settle));
      }).pipe(Effect.timeoutOption(STORY_ROOM_FLUSH_TIMEOUT), Effect.asVoid);

export class StoryCollabSession {
  readonly #storyId: string;
  readonly #projection: StoryProjectionHandle;
  #state = $state.raw<StoryCollabState>(StoryCollabState.Pending());
  #paint = $state.raw<JSONContent | null>(null);
  #room = $state.raw<StoryRoomBinding | null>(null);
  #generation = $state(0);
  #paintVersion = $state(0);
  #editor: Editor | null = null;

  constructor({ storyId, snapshotRoom, projection }: StoryCollabSessionOptions) {
    this.#storyId = storyId;
    this.#projection = projection;

    $effect(() => {
      const room = snapshotRoom();

      if (room === undefined) return;

      untrack(() => this.#dispatch(StoryCollabEvent.Snapshot({ room })));
    });

    $effect(() => {
      const state = this.#state;

      if (StoryCollabState.$is("Requesting")(state)) return untrack(() => this.#ticket());
      if (!StoryCollabState.$is("Refreshing")(state)) return;

      return untrack(() => this.#refresh(this.#room?.provider ?? null));
    });
  }

  get state() {
    return this.#state;
  }

  get room() {
    return storyCollabRoom(this.#state);
  }

  get mountKey() {
    const room = storyCollabRoom(this.#state);

    return room === null ? null : `${room}#${this.#generation}`;
  }

  get live() {
    const state = this.#state;

    return (
      StoryCollabState.$is("Live")(state) ||
      (StoryCollabState.$is("Refreshing")(state) && state.room !== null)
    );
  }

  get paint() {
    return this.#paint;
  }

  get paintVersion() {
    return this.#paintVersion;
  }

  get awareness() {
    return this.#room?.awareness ?? [];
  }

  token = () =>
    ReintersectClientRuntime.runPromise(
      storyTicketOutcome({ storyId: this.#storyId, editor: this.#editor }).pipe(
        Effect.tap(({ event }) => Effect.sync(() => this.#dispatch(event))),
        Effect.flatMap(({ token }) => token),
      ),
    );

  attachEditor = (editor: Editor) => {
    this.#editor = editor;

    if (StoryCollabState.$is("Refreshing")(this.#state)) editor.setEditable(false, false);

    return () => {
      if (this.#editor === editor) this.#editor = null;
    };
  };

  bindRoom = (binding: StoryRoomBinding) => {
    this.#room = binding;

    return () => {
      if (this.#room === binding) this.#room = null;
    };
  };

  receive = (payload: string) =>
    Option.match(storyRoomReason(payload), {
      onNone: () => undefined,
      onSome: (reason) => this.#dispatch(StoryCollabEvent.RoomMessage({ reason })),
    });

  synced = () => this.#dispatch(StoryCollabEvent.Synced());

  authFailed = () => this.#dispatch(StoryCollabEvent.AuthFailed());

  retry = () => this.#dispatch(StoryCollabEvent.Retry());

  #ticket() {
    return this.#fork(
      Effect.map(
        storyTicketOutcome({ storyId: this.#storyId, editor: this.#editor }),
        ({ event }) => event,
      ),
    );
  }

  #refresh(provider: HocuspocusProvider | null) {
    return this.#fork(Effect.zipRight(flushed(provider), storyRefreshOutcome(this.#storyId)));
  }

  #fork<E>(outcome: Effect.Effect<StoryCollabEvent, E, StoriesCollabRPCClient>) {
    const fiber = ReintersectClientRuntime.runFork(
      Effect.flatMap(outcome, (event) => Effect.sync(() => this.#dispatch(event))),
    );

    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }

  #repaint(paint: JSONContent | null) {
    this.#paint = paint;
    this.#paintVersion += 1;
  }

  #dispatch(event: StoryCollabEvent) {
    const previous = this.#state;
    const next = nextStoryCollabState(previous, event);

    if (next === previous) return;

    const blanked = storyCollabBlanked(next);
    const remounts =
      StoryCollabState.$is("Refreshing")(previous) && StoryCollabState.$is("Joining")(next);
    const keepsView = StoryCollabState.$is("Live")(previous) && storyCollabRoom(next) === null;

    if (StoryCollabState.$is("Refreshing")(next)) this.#editor?.setEditable(false, false);
    if (blanked || StoryCollabState.$is("Unavailable")(next)) {
      this.#repaint(null);
    } else if (StoryCollabEvent.$is("Refreshed")(event)) {
      this.#repaint(storyJsonContent(event.snapshot.doc));
    } else if (keepsView && this.#editor !== null) {
      this.#repaint(this.#editor.getJSON());
    }
    if (remounts) this.#generation += 1;

    this.#state = next;
    if (StoryCollabEvent.$is("Refreshed")(event)) this.#projection.write(event.snapshot);
    if (blanked) this.#projection.reload();
  }
}
