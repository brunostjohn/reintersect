import type { CallNotJoinableReason } from "@reintersect/effect/errors";
import type { CallNoun } from "$lib/components/calls/callNoun.svelte";
import type { CallEntryState } from "$lib/components/calls/callRecord";
import type { MemberJoinCredentials } from "$lib/components/calls/room/callApi";
import type { CallRoomApi } from "$lib/components/calls/room/types";
import type { CallMediaChoice, CallProfile } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { untrack } from "svelte";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { analytics } from "$lib/analytics";
import { createMemberCallApi } from "$lib/components/calls/room/callApi";
import { CallApiError } from "$lib/components/calls/room/callApiCodec";
import { claimRoomStart } from "$lib/components/calls/room/roomStart";
import { callPath } from "./callPaths";
import { type CallLeaveVia, CallSession } from "./callSession.svelte";

export interface CallRouteCall {
  readonly teamId: string | null;
  readonly scheduledFor: number | null;
  readonly startedAt: number | null;
  readonly timelineOriginMs: number | null;
}

export interface CallRouteApi extends CallRoomApi {
  join(): Promise<MemberJoinCredentials>;
  end(): Promise<void>;
}

export type CallRouteParticipantKind = "member" | "external";

interface CircleCallRouteHome {
  readonly teamSlug: string;
  readonly postId: string;
}

interface DmCallRouteHome {
  readonly partnerMemberId: string;
}

type CallRouteHome = CircleCallRouteHome | DmCallRouteHome;

export type CallRouteOptions = CallRouteHome & {
  readonly callId: string;
  readonly entry: CallEntryState | undefined;
  readonly call: () => CallRouteCall;
  readonly profiles: () => ReadonlyMap<string, CallProfile>;
  readonly enterable: () => boolean;
  readonly api?: CallRouteApi;
  readonly participantKind?: CallRouteParticipantKind;
  readonly memberWorkspace?: () => string | null;
};

const homePath = (home: CallRouteHome) =>
  "partnerMemberId" in home
    ? resolve(`/people/${home.partnerMemberId}`)
    : resolve(`/circles/${home.teamSlug}/conversation/${home.postId}`);

const nounOf = (home: CallRouteHome): CallNoun => ("partnerMemberId" in home ? "call" : "meeting");

const NOT_JOINABLE: Record<CallNotJoinableReason, (noun: CallNoun) => string> = {
  tooEarly: (noun) => m.calls_not_joinable_too_early({ noun }),
  ended: (noun) => m.calls_not_joinable_ended({ noun }),
  cancelled: (noun) => m.calls_not_joinable_cancelled({ noun }),
  lobby: (noun) => m.calls_not_joinable_lobby({ noun }),
  full: (noun) => m.calls_not_joinable_full({ noun }),
  guestsFull: (noun) => m.calls_not_joinable_full({ noun }),
};

export class CallRouteController {
  readonly #options: CallRouteOptions;
  readonly #api: CallRouteApi;
  readonly #participantKind: CallRouteParticipantKind;
  readonly #session: CallSession;
  #joinFailed = $state(false);
  #started = false;

  constructor(options: CallRouteOptions) {
    this.#options = options;
    this.#api =
      options.api ??
      createMemberCallApi({ callId: options.callId, roomDevice: options.entry?.room === true });
    this.#participantKind = options.participantKind ?? "member";
    this.#session = new CallSession({
      callId: () => options.callId,
      participantKind: this.#participantKind,
      profiles: options.profiles,
      memberWorkspace: options.memberWorkspace,
      timelineOriginMs: () => {
        const call = options.call();

        return call.timelineOriginMs ?? call.startedAt;
      },
    });

    $effect(() => {
      const enterable = options.enterable();

      untrack(() => this.#enter(enterable));
    });

    $effect(() => {
      if (this.#session.phase !== "ended") return;

      untrack(() => void goto(this.conversationPath, { replaceState: true }));
    });
  }

  get session() {
    return this.#session;
  }

  get phase() {
    return this.#session.phase;
  }

  get joinFailed() {
    return this.#joinFailed;
  }

  get conversationPath() {
    return homePath(this.#options);
  }

  get roomDevice() {
    return this.#session.roomDevice ?? this.#options.entry?.room === true;
  }

  join = (choice: CallMediaChoice) => this.#join(choice, false);

  leave = (via: CallLeaveVia) => this.#session.leave(via);

  leaveToConversation = async () => {
    await this.#session.leave("button");
    await goto(this.conversationPath);
  };

  end = () =>
    this.#session.end(this.#api.end).catch(() => {
      toast.error(m.calls_end_failed({ noun: nounOf(this.#options) }));
    });

  rejoin = () => this.#session.rejoin(this.#api.join);

  destroy() {
    this.#session.destroy();
  }

  #enter(enterable: boolean) {
    if (!enterable && this.#started) this.#session.preview.destroy();
    if (!enterable || this.#started) return;

    this.#started = true;

    if (this.#options.entry?.skipPreview === true) {
      void this.#join(this.#entryChoice(), true);
      return;
    }

    void this.#session.preview.start();
  }

  #entryChoice() {
    const { choice } = this.#session.preview;

    return this.roomDevice ? { ...choice, mic: true, cam: false } : choice;
  }

  async #join(choice: CallMediaChoice, previewSkipped: boolean) {
    const { callId, entry } = this.#options;
    const call = this.#options.call();

    this.#joinFailed = false;
    analytics.capture("call_join_requested", {
      post_id: "postId" in this.#options ? this.#options.postId : undefined,
      target_circle_id: call.teamId ?? undefined,
      call_id: callId,
      mode: call.scheduledFor === null ? "instant" : "scheduled",
      source: entry?.source ?? "direct",
      preview_skipped: previewSkipped,
      mic_enabled: choice.mic,
      camera_enabled: choice.cam,
      participant_kind: this.#participantKind,
    });

    const start = entry?.room === true ? claimRoomStart(callId) : undefined;

    try {
      const joined = await this.#session.connect({
        choice,
        fetchCredentials: start ? () => start.committed.then(this.#api.join) : this.#api.join,
        api: this.#api,
        microphone: start?.microphone,
      });

      if (joined || this.#session.destroyed) return;

      this.#joinFailed = true;
    } catch (error) {
      if (this.#session.destroyed || (await this.#refused(error))) return;
    }

    if (previewSkipped) await this.#session.preview.start();
  }

  async #refused(error: unknown) {
    const failure = error instanceof CallApiError ? error.failure : null;

    if (failure?.kind === "anotherCallLive" && "teamSlug" in this.#options) {
      const { teamSlug, entry } = this.#options;
      const target = callPath({ teamSlug, postId: failure.postId, callId: failure.callId });

      await goto(target, { replaceState: true, state: entry ? { callEntry: entry } : {} });
      return true;
    }

    if (failure?.kind === "notJoinable") {
      toast(NOT_JOINABLE[failure.reason](nounOf(this.#options)));
      return false;
    }

    if (failure?.kind === "readOnly") {
      toast(m.connect_calls_join_read_only());
      return false;
    }

    analytics.capture("call_join_failed", {
      call_id: this.#options.callId,
      participant_kind: this.#participantKind,
      reason: "network",
    });
    this.#joinFailed = true;
    return false;
  }
}
