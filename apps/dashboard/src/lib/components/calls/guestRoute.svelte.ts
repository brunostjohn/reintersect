import type { CallLinkInvalidReason } from "@reintersect/effect/errors";
import type {
  CallPresentPerson,
  GuestCallApi,
  GuestEntryDetails,
} from "$lib/components/calls/guest/types";
import type { CallMediaChoice, CallMeta, CallProfile } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { untrack } from "svelte";
import { goto } from "$app/navigation";
import { analytics } from "$lib/analytics";
import { GuestSession } from "$lib/components/calls/guest/guestSession.svelte";
import { type CallLinkInfo, createGuestCallApi } from "$lib/components/calls/room/callApi";
import { CallApiError } from "$lib/components/calls/room/callApiCodec";
import { type CallLeaveVia, CallSession } from "./callSession.svelte";

export type GuestDoorStatus =
  | "entry"
  | "entering"
  | "scheduled"
  | "lobby"
  | "joining"
  | "ready"
  | "ended"
  | "removed";

export type GuestRouteView =
  | { readonly kind: "loading" }
  | { readonly kind: "invalid"; readonly reason: CallLinkInvalidReason | null }
  | { readonly kind: "doorway"; readonly status: GuestDoorStatus }
  | { readonly kind: "call" }
  | { readonly kind: "left" };

type GuestLobbyOutcome = "joined" | "abandoned" | "ended";

type GuestLinkState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly info: CallLinkInfo }
  | { readonly kind: "invalid"; readonly reason: CallLinkInvalidReason | null };

export interface GuestRouteOptions {
  readonly shareToken: string;
  readonly inviteToken?: string;
  readonly now?: () => number;
}

const NO_PROFILES: ReadonlyMap<string, CallProfile> = new Map();

const CLOSED_LINK = new Set<CallLinkInfo["status"]>(["ended", "cancelled"]);

export const GUEST_LINK_REFRESH_MS = 10_000;

const callIdKey = (shareToken: string) => `reintersect.call.guest.${shareToken}.callId`;

const readCallId = (shareToken: string) => {
  try {
    return globalThis.sessionStorage?.getItem(callIdKey(shareToken)) ?? null;
  } catch {
    return null;
  }
};

const writeCallId = (shareToken: string, callId: string) => {
  try {
    globalThis.sessionStorage?.setItem(callIdKey(shareToken), callId);
  } catch {
    return;
  }
};

export class GuestRouteController {
  readonly #options: GuestRouteOptions;
  readonly #now: () => number;
  readonly #api;
  readonly #session: CallSession;
  #link = $state.raw<GuestLinkState>({ kind: "loading" });
  #guest = $state.raw<GuestSession | null>(null);
  #details = $state.raw<GuestEntryDetails>({ name: "", email: "" });
  #callId = $state<string | null>(null);
  #dismissed = $state(false);
  #lobbySince = $state<number | null>(null);
  #joinFailed = $state(false);
  #wantsIn = false;
  #credential: string | null = null;
  #lobbyReported = false;
  #refreshTimer: ReturnType<typeof setTimeout> | null = null;
  #destroyed = false;

  readonly #sessionApi: GuestCallApi = {
    enter: async (details) => {
      const entered = await this.#api.enter(details);

      this.#callId = entered.callId;
      writeCallId(this.#options.shareToken, entered.callId);

      return entered;
    },
    state: (credential) => {
      this.#credential = credential;
      return this.#api.state(credential);
    },
    join: (credential) => {
      this.#credential = credential;
      return this.#api.join(credential);
    },
  };

  readonly #meta = $derived.by((): CallMeta | null => {
    const link = this.#link;

    if (link.kind !== "ready") return null;

    return {
      circleEmoji: "",
      circleName: "",
      conversationTitle: m.calls_recap_guest_call_with({ workspace: link.info.workspaceName }),
    };
  });

  readonly #view = $derived.by((): GuestRouteView => {
    const link = this.#link;
    const status = this.#guest?.status;
    const { phase } = this.#session;

    if (link.kind !== "ready") return link;
    if (CLOSED_LINK.has(link.info.status) || this.#dismissed)
      return { kind: "doorway", status: "ended" };
    if (phase === "left") return { kind: "left" };
    if (phase === "ended") return { kind: "doorway", status: "ended" };
    if (this.#session.room?.disconnectReason === "removed")
      return { kind: "doorway", status: "removed" };
    if (phase === "connecting") return { kind: "doorway", status: "joining" };
    if (phase !== "preview") return { kind: "call" };

    switch (status) {
      case undefined:
        return { kind: "loading" };
      case "joinable":
        return { kind: "doorway", status: "joining" };
      default:
        return { kind: "doorway", status };
    }
  });

  readonly #present = $derived.by((): readonly CallPresentPerson[] => {
    const guest = this.#guest;
    const link = this.#link;

    if (guest !== null && guest.status !== "entry" && guest.status !== "entering")
      return guest.present;

    return link.kind === "ready" ? link.info.present : [];
  });

  readonly #presentCount = $derived.by(() => {
    const guest = this.#guest;

    if (guest !== null && guest.status !== "entry" && guest.status !== "entering")
      return guest.presentCount;

    return this.#present.length;
  });

  constructor(options: GuestRouteOptions) {
    this.#options = options;
    this.#now = options.now ?? Date.now;
    this.#api = createGuestCallApi(options);
    this.#callId = readCallId(options.shareToken);
    this.#session = new CallSession({
      callId: () => this.#callId,
      participantKind: "guest",
      profiles: () => NO_PROFILES,
    });

    $effect(() => {
      const status = this.#guest?.status;

      untrack(() => this.#observe(status));
    });
  }

  get view() {
    return this.#view;
  }

  get meta() {
    return this.#meta;
  }

  get session() {
    return this.#session;
  }

  get guest() {
    return this.#guest;
  }

  get details() {
    return this.#details;
  }

  get present() {
    return this.#present;
  }

  get presentCount() {
    return this.#presentCount;
  }

  get callTitle() {
    const link = this.#link;

    return link.kind === "ready" ? link.info.title : null;
  }

  get waitingSince() {
    return this.#lobbySince;
  }

  get joinFailed() {
    return this.#joinFailed;
  }

  get scheduledFor() {
    const link = this.#link;

    return this.#guest?.scheduledFor ?? (link.kind === "ready" ? link.info.scheduledFor : null);
  }

  load = async () => {
    try {
      const info = await this.#api.linkInfo();

      if (info.memberPath !== null) {
        await goto(info.memberPath, { replaceState: true });
        return;
      }

      this.#link = { kind: "ready", info };

      if (!CLOSED_LINK.has(info.status)) {
        this.#guest = new GuestSession({
          api: this.#sessionApi,
          shareToken: this.#options.shareToken,
        });
        void this.#session.preview.start();
        this.#scheduleRefresh();
      }
    } catch (error) {
      const failure = error instanceof CallApiError ? error.failure : null;

      this.#link = {
        kind: "invalid",
        reason: failure?.kind === "linkInvalid" ? failure.reason : null,
      };
    }
  };

  join = async (details: GuestEntryDetails) => {
    const guest = this.#guest;

    if (guest === null) return;

    const retrying = this.#joinFailed;

    this.#wantsIn = true;
    this.#joinFailed = false;

    if (guest.status === "ready" && retrying) {
      guest.resume();
      return;
    }
    if (guest.status === "ready") {
      await this.#connect();
      return;
    }
    if (guest.status !== "entry") return;

    this.#details = details;
    await guest.enter(details);
  };

  leave = (via: CallLeaveVia) => this.#session.leave(via);

  leaveCall = async () => {
    if (this.#session.live) {
      await this.#session.leave("button");
      return;
    }

    this.#dismissed = true;
  };

  leaveLobby = () => {
    this.#wantsIn = false;
    this.#lobbySince = null;
    this.#guest?.reset();
  };

  rejoin = () => {
    const credential = this.#credential;

    if (credential === null) return;

    return this.#session.rejoin(async () => {
      const result = await this.#api.join(credential);

      if ("url" in result) return result;

      throw new CallApiError({ failure: { kind: "notJoinable", reason: "lobby" } });
    });
  };

  destroy() {
    this.#destroyed = true;
    this.#clearRefresh();
    this.#report("abandoned");
    this.#guest?.destroy();
    this.#session.destroy();
  }

  async #connect() {
    const credentials = this.#guest?.credentials;
    const credential = this.#credential;

    if (!credentials || credential === null) return;

    const { choice } = this.#session.preview;

    this.#wantsIn = false;
    this.#captureJoinRequested(choice);

    const joined = await this.#session.connect({
      choice,
      fetchCredentials: () => Promise.resolve(credentials),
      api: this.#api.roomApi(credential),
    });

    if (joined || this.#session.destroyed) return;

    this.#joinFailed = true;
  }

  #observe(status: GuestSession["status"] | undefined) {
    if (status === "lobby" || status === "scheduled") this.#lobbySince ??= this.#now();

    if (status === "ended" || status === "removed") {
      this.#report("ended");
      this.#session.preview.stop();
    }

    if (status === "ready") {
      this.#report("joined");

      if (this.#wantsIn) void this.#connect();
    }
  }

  #scheduleRefresh() {
    this.#clearRefresh();
    this.#refreshTimer = setTimeout(() => void this.#refresh(), GUEST_LINK_REFRESH_MS);
  }

  #clearRefresh() {
    if (this.#refreshTimer !== null) clearTimeout(this.#refreshTimer);

    this.#refreshTimer = null;
  }

  async #refresh() {
    this.#refreshTimer = null;

    const status = this.#guest?.status;

    if (this.#destroyed) return;
    if (status !== "entry" && status !== "entering") return this.#scheduleRefresh();

    const info = await this.#api.linkInfo().catch(() => null);

    if (this.#destroyed) return;
    if (info === null) return this.#scheduleRefresh();

    this.#link = { kind: "ready", info };

    if (CLOSED_LINK.has(info.status)) this.#session.preview.stop();
    else this.#scheduleRefresh();
  }

  #captureJoinRequested(choice: CallMediaChoice) {
    const link = this.#link;
    const callId = this.#callId;

    if (link.kind !== "ready" || callId === null) return;

    analytics.capture("call_join_requested", {
      call_id: callId,
      mode: this.scheduledFor === null ? "instant" : "scheduled",
      source: "guest_link",
      preview_skipped: false,
      mic_enabled: choice.mic,
      camera_enabled: choice.cam,
      participant_kind: "guest",
    });
  }

  #report(outcome: GuestLobbyOutcome) {
    const since = this.#lobbySince;
    const callId = this.#callId;

    if (since === null || callId === null || this.#lobbyReported) return;

    this.#lobbyReported = true;
    analytics.capture("call_lobby_waited", {
      call_id: callId,
      wait_seconds: Math.floor((this.#now() - since) / 1000),
      outcome,
    });
  }
}
