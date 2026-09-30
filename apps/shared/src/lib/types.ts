import type { PublicRecapResponse } from "@reintersect/effect/types/publicRecap";
import type { RecapPane } from "@reintersect/recap-svelte";
import type { Data, Effect } from "effect";
import type { readSharedRsvp } from "$lib/server/rsvpApi";

export type SharedRecapChrome = PublicRecapResponse;

export type SharedRecapFacts = Pick<SharedRecapChrome, "call" | "summary">;

export type SharedRsvp = Effect.Effect.Success<ReturnType<typeof readSharedRsvp>>;

export interface RecapPermalink {
  readonly pane: RecapPane;
  readonly segment: number | undefined;
  readonly message: string | undefined;
}

export interface RuntimeLocation {
  readonly hostname: string;
  readonly origin: string;
  readonly port: string;
  readonly protocol: string;
}

export type SharedRecapUnavailableReason = "rateLimited" | "upstream" | "unreachable" | "timeout";

export type SharedRecapState = Data.TaggedEnum<{
  Ready: { readonly recap: SharedRecapChrome };
  Missing: Record<never, never>;
  NotReady: Record<never, never>;
  Unavailable: { readonly reason: SharedRecapUnavailableReason };
}>;
