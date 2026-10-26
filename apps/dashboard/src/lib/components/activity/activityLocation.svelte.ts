import type { ActivityLinkFocus } from "@reintersect/effect/schema";
import type { ActivityEntry, ActivityFilter } from "./types";
import { decodeActivityLinkFocus } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";
import { onMount } from "svelte";
import { afterNavigate, goto } from "$app/navigation";
import { navigating, page } from "$app/state";
import { activityFocusHash, activityHash } from "./activityHref";

export const ACTIVITY_PATH = "/activity";

const ActivityOpenedFromSchema = Schema.Literal(
  "sidebar",
  "home_needs_line",
  "home_caught_up",
  "home_brief",
  "push",
  "keyboard",
);

export type ActivityOpenedFrom = typeof ActivityOpenedFromSchema.Type;

export interface ActivityLocationParams {
  readonly filter: ActivityFilter;
  readonly item: string | null;
  readonly subject: string | null;
  readonly from: ActivityOpenedFrom | null;
  readonly focus: ActivityLinkFocus | null;
}

export const readActivityLocation = (url: URL): ActivityLocationParams => {
  const params = url.searchParams;

  return {
    filter: params.get("filter") === "unread" ? "unread" : "all",
    item: params.get("item"),
    subject: params.get("subject"),
    from: Option.getOrNull(
      Schema.decodeUnknownOption(ActivityOpenedFromSchema)(params.get("from")),
    ),
    focus: Option.getOrNull(decodeActivityLinkFocus(params.get("focus"))),
  };
};

export interface ActivityHrefOptions {
  readonly filter: ActivityFilter;
  readonly item: string | null;
  readonly hash: string;
}

export const activityHref = ({ filter, item, hash }: ActivityHrefOptions) => {
  const params = new URLSearchParams();

  if (filter === "unread") params.set("filter", filter);
  if (item !== null) params.set("item", item);

  const query = params.toString();

  return `${ACTIVITY_PATH}${query === "" ? "" : `?${query}`}${hash}`;
};

const NAVIGATE = { keepFocus: true, noScroll: true } as const;

interface Landing {
  readonly id: string;
  readonly hash: string;
}

export interface ActivityLandOptions {
  readonly filter: ActivityFilter;
  readonly item: string | null;
  readonly entry: ActivityEntry | undefined;
  readonly focus: ActivityLinkFocus | null;
  readonly push?: boolean;
}

const landingHash = (entry: ActivityEntry | undefined, focus: ActivityLinkFocus | null) => {
  if (entry === undefined) return "";

  return focus === null ? activityHash(entry) : activityFocusHash(entry, focus);
};

class ActivityLocation {
  #routerReady = false;
  #queued: (() => void) | undefined;
  #landing = $state<Landing | null>(null);
  #landedId = $state<string | null>(null);

  constructor() {
    onMount(() => {
      if (navigating.type === null) this.#settleRouter();
    });
    afterNavigate(() => this.#settleRouter());

    $effect(() => {
      const landing = this.#landing;

      if (landing !== null && page.url.hash === landing.hash) this.#landedId = landing.id;
    });
  }

  #settleRouter() {
    const queued = this.#queued;

    this.#routerReady = true;
    this.#queued = undefined;
    queued?.();
  }

  #write(navigate: () => void) {
    if (this.#routerReady) navigate();
    else this.#queued = navigate;
  }

  landed(id: string | null) {
    const landing = this.#landing;

    return landing === null || landing.id !== id || this.#landedId === landing.id;
  }

  land({ filter, item, entry, focus, push = false }: ActivityLandOptions) {
    const hash = landingHash(entry, focus);
    const options = { filter, item, hash };

    if (push) this.push(options);
    else this.replace(options);

    this.#landing =
      item !== null && hash !== "" && page.url.hash !== hash ? { id: item, hash } : null;
  }

  forgetSource() {
    const url = new URL(page.url);

    if (!url.searchParams.has("from")) return;

    url.searchParams.delete("from");
    this.#write(() => void goto(url, { ...NAVIGATE, replaceState: true, state: page.state }));
  }

  get pushedItem() {
    return page.state.activityItem;
  }

  replace(options: ActivityHrefOptions) {
    this.#write(
      () =>
        void goto(activityHref(options), { ...NAVIGATE, replaceState: true, state: page.state }),
    );
  }

  push(options: ActivityHrefOptions) {
    this.#write(
      () =>
        void goto(activityHref(options), {
          ...NAVIGATE,
          state: { ...page.state, activityItem: options.item ?? undefined },
        }),
    );
  }
}

export const useActivityLocation = () => new ActivityLocation();
