import type { CallNotJoinableReason } from "@reintersect/effect/errors";
import type { CallEntryState } from "$lib/components/calls/callRecord";
import type { CallMediaChoice, CallProfile } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { analytics } from "$lib/analytics";
import { CallApiError, createMemberCallApi } from "$lib/components/calls/room/callApi";
import { callPath } from "./callPaths";
import { type CallLeaveVia, CallSession } from "./callSession.svelte";

export interface CallRouteCall {
  readonly teamId: string;
  readonly scheduledFor: number | null;
  readonly startedAt: number | null;
  readonly timelineOriginMs: number | null;
}

export interface CallRouteOptions {
  readonly teamSlug: string;
  readonly postId: string;
  readonly callId: string;
  readonly entry: CallEntryState | undefined;
  readonly call: () => CallRouteCall;
  readonly profiles: () => ReadonlyMap<string, CallProfile>;
}

const NOT_JOINABLE: Record<CallNotJoinableReason, string> = {
  tooEarly: m.calls_not_joinable_too_early(),
  ended: m.calls_not_joinable_ended(),
  cancelled: m.calls_not_joinable_cancelled(),
  lobby: m.calls_not_joinable_lobby(),
  full: m.calls_not_joinable_full(),
  guestsFull: m.calls_not_joinable_full(),
};

export class CallRouteController {
  readonly #options: CallRouteOptions;
  readonly #api;
  readonly #session: CallSession;
  #joinFailed = $state(false);

  constructor(options: CallRouteOptions) {
    this.#options = options;
    this.#api = createMemberCallApi({ callId: options.callId });
    this.#session = new CallSession({
      callId: () => options.callId,
      participantKind: "member",
      profiles: options.profiles,
      timelineOriginMs: () => {
        const call = options.call();

        return call.timelineOriginMs ?? call.startedAt;
      },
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
    const { teamSlug, postId } = this.#options;

    return resolve(`/circles/${teamSlug}/conversation/${postId}`);
  }

  start() {
    if (this.#options.entry?.skipPreview === true) {
      void this.#join(this.#session.preview.choice, true);
      return;
    }

    void this.#session.preview.start();
  }

  join = (choice: CallMediaChoice) => this.#join(choice, false);

  leave = (via: CallLeaveVia) => this.#session.leave(via);

  leaveToConversation = async () => {
    await this.#session.leave("button");
    await goto(this.conversationPath);
  };

  end = () =>
    this.#session.end(this.#api.end).catch(() => {
      toast.error(m.calls_end_failed());
    });

  rejoin = () => this.#session.rejoin(this.#api.join);

  destroy() {
    this.#session.destroy();
  }

  async #join(choice: CallMediaChoice, previewSkipped: boolean) {
    const { postId, callId, entry } = this.#options;
    const call = this.#options.call();

    this.#joinFailed = false;
    analytics.capture("call_join_requested", {
      post_id: postId,
      target_circle_id: call.teamId,
      call_id: callId,
      mode: call.scheduledFor === null ? "instant" : "scheduled",
      source: entry?.source ?? "direct",
      preview_skipped: previewSkipped,
      mic_enabled: choice.mic,
      camera_enabled: choice.cam,
      participant_kind: "member",
    });

    try {
      const joined = await this.#session.connect({
        choice,
        fetchCredentials: this.#api.join,
        api: this.#api,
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

    if (failure?.kind === "anotherCallLive") {
      const { teamSlug, entry } = this.#options;
      const target = callPath({ teamSlug, postId: failure.postId, callId: failure.callId });

      await goto(target, { replaceState: true, state: entry ? { callEntry: entry } : {} });
      return true;
    }

    if (failure?.kind === "notJoinable") {
      toast(NOT_JOINABLE[failure.reason]);
      return false;
    }

    analytics.capture("call_join_failed", {
      call_id: this.#options.callId,
      participant_kind: "member",
      reason: "network",
    });
    this.#joinFailed = true;
    return false;
  }
}
