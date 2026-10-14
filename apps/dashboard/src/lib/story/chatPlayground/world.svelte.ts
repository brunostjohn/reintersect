// i18n-ignore-file: storybook playground
import type { StoryZeroMutation, StoryZeroView } from "$lib/components/agents/storyZero";
import type { LocalEdits } from "./placement";
import type { Projection } from "./projection";
import {
  type ChatScript,
  CORPUS,
  corpusById,
  exactMatchScore,
  fakeStructure,
  PLACE_DELAY_MS,
  RECHECK_DELAY_MS,
  scriptDurationMs,
} from "@reintersect/chat-structuring";
import { Array, Option } from "effect";
import { PlaybackClock } from "./clock.svelte";
import { applyMutation } from "./mutations";
import { NO_LOCAL_EDITS, placeLocalMessages } from "./placement";
import { project } from "./projection";
import { viewFor } from "./zeroViews";

export interface ChatPlaygroundOptions {
  readonly scriptId?: string;
  readonly atMs?: number;
  readonly mistakes?: boolean;
  readonly gold?: boolean;
  readonly viewer?: string;
  readonly seed?: number;
  readonly readAtMs?: number | null;
}

interface CachedView {
  readonly projection: Projection;
  readonly view: StoryZeroView;
}

const DEFAULT_SEED = 7;

const DEFAULT_VIEWER = "theo";

const [DEFAULT_SCRIPT] = CORPUS;

const SETTLE_MS = Math.ceil(RECHECK_DELAY_MS * 1.25);

const scriptFor = (id: string) => Option.getOrElse(corpusById(id), () => DEFAULT_SCRIPT);

const durationOf = (script: ChatScript) => scriptDurationMs(script) + SETTLE_MS;

const defaultReadAt = (atMs: number) => (atMs > 0 ? Math.floor(atMs / 2) : null);

export class ChatPlaygroundWorld {
  readonly clock: PlaybackClock;
  readonly seed: number;

  #scriptId = $state(DEFAULT_SCRIPT.id);
  #mistakes = $state(true);
  #gold = $state(false);
  #viewer = $state(DEFAULT_VIEWER);
  #local = $state.raw<LocalEdits>(NO_LOCAL_EDITS);
  #readAtMs = $state<number | null>(null);

  readonly #script = $derived(scriptFor(this.#scriptId));
  readonly #events;
  readonly #projection;
  readonly #readThrough;
  readonly #f1;

  readonly #snapshots = new Map<string, CachedView>();
  readonly #views = new Map<string, StoryZeroView>();
  readonly #placementTimers = new Set<ReturnType<typeof setTimeout>>();

  constructor({
    scriptId,
    atMs = 0,
    mistakes = true,
    gold = false,
    viewer = DEFAULT_VIEWER,
    seed = DEFAULT_SEED,
    readAtMs,
  }: ChatPlaygroundOptions = {}) {
    const script = scriptFor(scriptId ?? DEFAULT_SCRIPT.id);

    this.seed = seed;
    this.#scriptId = script.id;
    this.#mistakes = mistakes;
    this.#gold = gold;
    this.#viewer = viewer;
    this.#readAtMs = readAtMs === undefined ? defaultReadAt(atMs) : readAtMs;
    this.clock = new PlaybackClock({
      startAt: script.startAt,
      durationMs: durationOf(script),
      atMs,
    });
    this.#events = $derived(
      fakeStructure(this.#mistakes ? this.#script : { ...this.#script, mistakes: [] }, this.seed),
    );
    this.#projection = $derived(
      project({
        script: this.#script,
        events: this.#events,
        atMs: this.clock.atMs,
        local: this.#local,
        viewer: this.#viewer,
      }),
    );
    this.#readThrough = $derived.by(() => {
      const readOffsetMs = this.#readAtMs;
      if (readOffsetMs === null) return null;

      const readAt = Date.parse(this.#script.startAt) + readOffsetMs;

      return this.#projection.stream.findLast((entry) => entry.createdAt <= readAt)?.id ?? null;
    });
    this.#f1 = $derived.by(() => {
      const { stream, gold: goldLabels, predicted } = this.#projection;
      const shown = Array.filterMap(stream, (entry) =>
        Option.flatMap(Option.fromNullable(entry.messageId), (id) =>
          Option.map(Option.fromNullable(goldLabels.get(id)), (label) => [id, label] as const),
        ),
      );

      return exactMatchScore({ gold: new Map(shown), predicted, singletons: "exclude" }).f1;
    });
  }

  get script() {
    return this.#script;
  }

  get projection() {
    return this.#projection;
  }

  get mistakes() {
    return this.#mistakes;
  }

  get gold() {
    return this.#gold;
  }

  get viewer() {
    return this.#viewer;
  }

  get f1() {
    return this.#f1;
  }

  setMistakes = (on: boolean) => {
    this.#mistakes = on;
  };

  setGold = (on: boolean) => {
    this.#gold = on;
  };

  selectScript = (id: string) => {
    const script = scriptFor(id);

    this.#scriptId = script.id;
    this.#local = NO_LOCAL_EDITS;
    this.#snapshots.clear();
    this.clock.reset({ startAt: script.startAt, durationMs: durationOf(script) });
  };

  #snapshot = (key: string, queryName: string | undefined, args: unknown) => {
    const projection = this.#projection;
    const cached = this.#snapshots.get(key);

    if (cached?.projection === projection) return cached.view;

    const next = viewFor({
      projection,
      viewer: this.#viewer,
      circleName: Array.headNonEmpty(this.#script.circles).name,
      readThrough: this.#readThrough,
    })(queryName, args);

    this.#snapshots.set(key, { projection, view: next });

    return next;
  };

  viewFor = (queryName: string | undefined, args: unknown): StoryZeroView => {
    const key = `${queryName ?? ""}:${JSON.stringify(args)}`;
    const existing = this.#views.get(key);

    if (existing) return existing;

    const snapshot = () => this.#snapshot(key, queryName, args);
    const view: StoryZeroView = {
      get current() {
        return snapshot().current;
      },
      get details() {
        return snapshot().details;
      },
    };

    this.#views.set(key, view);

    return view;
  };

  mutate = (mutation: StoryZeroMutation) => {
    this.#local = applyMutation(
      {
        local: this.#local,
        atMs: this.clock.atMs,
        viewer: this.#viewer,
        scriptId: this.#scriptId,
        stream: this.#projection.stream,
      },
      mutation,
    );

    if (mutation.mutatorName === "circleChat.send") this.#schedulePlacement();

    return Promise.resolve();
  };

  #schedulePlacement = () => {
    const timer = setTimeout(() => {
      this.#placementTimers.delete(timer);
      this.#local = placeLocalMessages({ local: this.#local, stream: this.#projection.stream });
    }, PLACE_DELAY_MS);

    this.#placementTimers.add(timer);
  };

  destroy = () => {
    this.clock.destroy();
    this.#snapshots.clear();
    this.#views.clear();

    for (const timer of this.#placementTimers) clearTimeout(timer);
    this.#placementTimers.clear();
  };
}
