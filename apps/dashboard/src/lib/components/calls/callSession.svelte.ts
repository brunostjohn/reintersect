import type { CallControlVia, FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import type { PreparedMicrophone } from "$lib/components/calls/room/roomMicrophone";
import type {
  CallCredentials,
  CallDeviceKind,
  CallDisconnectReason,
  CallPhase,
  CallRoomApi,
  CallRoomEvent,
} from "$lib/components/calls/room/types";
import type { CallPopOutMode } from "$lib/components/calls/stage/pip";
import type {
  CallCatchUpLine,
  CallEchoKind,
  CallMediaChoice,
  CallPanelTab,
  CallProfile,
  CallViewerKind,
} from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { PreviewMedia } from "$lib/components/calls/preview/previewMedia.svelte";
import { CallRoom } from "$lib/components/calls/room/callRoom.svelte";
import { detectCapabilities } from "$lib/components/calls/room/devices";
import { createLiveKitRoom, createRoomDeviceRoom } from "$lib/components/calls/room/roomFactory";
import { isLastMember } from "$lib/components/calls/stage/endControl";
import { loadMediaChoice, saveMediaChoice } from "./savedMediaChoice";

export type CallSessionPhase =
  | "preview"
  | "connecting"
  | "in_call"
  | "left"
  | "ended"
  | "disconnected";

export type CallLeaveVia = "button" | "navigation" | "unload";

export type CallShortcut = "mic" | "camera" | "screenShare" | "panel";

type CallLeftVia = FrontendAnalyticsEventProperties["call_left"]["left_via"];

type CallRecordOpenVia = FrontendAnalyticsEventProperties["call_record_opened"]["via"];

export interface CallSessionOptions {
  readonly callId: () => string | null;
  readonly participantKind: CallViewerKind;
  readonly profiles: () => ReadonlyMap<string, CallProfile>;
  readonly timelineOriginMs?: () => number | null;
  readonly memberWorkspace?: () => string | null;
}

export interface CallSessionCredentials extends CallCredentials {
  readonly roomDevice?: boolean;
}

export interface CallSessionConnectOptions {
  readonly choice: CallMediaChoice;
  readonly fetchCredentials: () => Promise<CallSessionCredentials>;
  readonly api: CallRoomApi;
  readonly microphone?: PreparedMicrophone;
}

const LEFT_VIA: Record<CallDisconnectReason, CallLeftVia> = {
  left: "button",
  removed: "removed",
  ended: "ended_by_host",
  duplicate_identity: "connection_lost",
  connection_lost: "connection_lost",
  token: "connection_lost",
  unknown: "connection_lost",
};

const DEVICE_ERRORS: Record<CallDeviceKind, string> = {
  audioinput: m.calls_stage_device_error_microphone(),
  videoinput: m.calls_stage_device_error_camera(),
  audiooutput: m.calls_stage_device_error_speaker(),
};

const SCREEN_SHARE_ERROR = m.calls_stage_screen_share_error();

const LIVE_PHASES = new Set<CallPhase>(["connecting", "connected", "reconnecting"]);

const toSessionPhase = (room: CallRoom): CallSessionPhase => {
  switch (room.phase) {
    case "idle":
    case "connecting":
      return room.joinedAtMs === null ? "connecting" : "in_call";
    case "connected":
    case "reconnecting":
      return "in_call";
    case "ended":
      return "ended";
    case "disconnected":
      return room.disconnectReason === "left" ? "left" : "disconnected";
  }
};

export class CallSession {
  readonly #options: CallSessionOptions;
  readonly #preview = new PreviewMedia({ initial: loadMediaChoice() });
  readonly #speakerSelect = detectCapabilities(false).speakerSelect;
  #room = $state.raw<CallRoom | null>(null);
  #roomDevice = $state<boolean | null>(null);
  #connecting = $state(false);
  #panelOpen = $state(false);
  #panelTab = $state<CallPanelTab>("chat");
  #leaveVia: CallLeftVia | null = null;
  #shortcut: CallShortcut | null = null;
  #joined = false;
  #destroyed = false;

  readonly #phase = $derived.by(() => {
    const room = this.#room;

    if (room === null) return this.#connecting ? "connecting" : "preview";

    return toSessionPhase(room);
  });

  constructor(options: CallSessionOptions) {
    this.#options = options;

    $effect(() => {
      const error = this.#room?.deviceError;

      if (error) toast.error(error.kind === null ? SCREEN_SHARE_ERROR : DEVICE_ERRORS[error.kind]);
    });

    $effect(() => {
      const room = this.#room;

      if (room?.phase === "disconnected" && room.disconnectReason === "token") {
        toast.error(m.calls_stage_disconnected_toast());
      }
    });
  }

  get phase() {
    return this.#phase;
  }

  get live() {
    return this.#phase === "in_call";
  }

  get destroyed() {
    return this.#destroyed;
  }

  get room() {
    return this.#room;
  }

  get roomDevice() {
    return this.#roomDevice;
  }

  get preview() {
    return this.#preview;
  }

  get speakerSelect() {
    return this.#speakerSelect;
  }

  get panelOpen() {
    return this.#panelOpen;
  }

  get panelTab() {
    return this.#panelTab;
  }

  setPanelOpen = (open: boolean) => {
    const opening = open && !this.#panelOpen;

    this.#panelOpen = open;

    if (opening) queueMicrotask(() => this.#trackPanelOpened());
  };

  setPanelTab = (tab: CallPanelTab) => {
    this.#panelTab = tab;
  };

  onShortcut = (name: CallShortcut) => {
    this.#shortcut = name;
  };

  async connect({ choice, fetchCredentials, api, microphone }: CallSessionConnectOptions) {
    if (this.#destroyed || this.#connecting || this.#room !== null) {
      microphone?.release();
      return false;
    }

    this.#connecting = true;

    try {
      const credentials = await fetchCredentials();

      if (this.#destroyed) return false;

      const roomDevice = credentials.roomDevice === true;

      this.#roomDevice = roomDevice;

      if (!roomDevice) saveMediaChoice(choice);

      const room = new CallRoom({
        factory: roomDevice ? createRoomDeviceRoom : createLiveKitRoom,
        roomDevice,
        profiles: this.#options.profiles,
        api,
        selfKind: this.#options.participantKind,
        timelineOriginMs: this.#options.timelineOriginMs,
        memberWorkspace: this.#options.memberWorkspace,
        onEvent: (event) => this.#track(event),
      });

      this.#room = room;

      const connected = await room.connect({ ...credentials, ...choice, microphone }).then(
        () => room.phase !== "disconnected",
        () => false,
      );

      if (this.#destroyed) {
        this.#leaveVia = "navigation";
        await room.disconnect("left");
        this.#room = null;
        return false;
      }

      if (!connected) {
        this.#capture((callId) =>
          analytics.capture("call_join_failed", {
            call_id: callId,
            participant_kind: this.#options.participantKind,
            reason: room.disconnectReason === "token" ? "token" : "connect",
          }),
        );
        this.#room = null;

        if (LIVE_PHASES.has(room.phase)) await room.disconnect("connection_lost");

        return false;
      }

      return true;
    } finally {
      microphone?.release();
      this.#connecting = false;
    }
  }

  trackRewindOpened = () => {
    this.#capture((callId) =>
      analytics.capture("call_rewind_opened", {
        call_id: callId,
        viewer: this.#options.participantKind,
      }),
    );
  };

  trackCaptionsToggled = (on: boolean) => {
    this.#capture((callId) =>
      analytics.capture("call_captions_toggled", {
        call_id: callId,
        on,
        viewer: this.#options.participantKind,
      }),
    );
  };

  trackRecordOpened = (via: CallRecordOpenVia) => {
    this.#capture((callId) => analytics.capture("call_record_opened", { call_id: callId, via }));
  };

  trackEchoOpened = (kind: CallEchoKind) => {
    this.#capture((callId) => analytics.capture("call_echo_opened", { call_id: callId, kind }));
  };

  trackNudgeRequested = () => {
    this.#capture((callId) => analytics.capture("call_nudge_requested", { call_id: callId }));
  };

  trackPoppedOut = (mode: CallPopOutMode) => {
    this.#capture((callId) =>
      analytics.capture("call_popped_out", {
        call_id: callId,
        via: "sidebar",
        picture_in_picture: mode,
      }),
    );
  };

  trackCatchUpShown = (lineCount: number) => {
    this.#capture((callId) =>
      analytics.capture("call_catch_up_shown", {
        call_id: callId,
        catch_up_surface: "stage",
        line_count: lineCount,
      }),
    );
  };

  trackCatchUpOpened = (kind: CallCatchUpLine["kind"]) => {
    this.#capture((callId) => analytics.capture("call_catch_up_opened", { call_id: callId, kind }));
  };

  releasePreview = () => {
    this.#preview.destroy();
  };

  async leave(via: CallLeaveVia) {
    const room = this.#room;

    if (room === null || !LIVE_PHASES.has(room.phase)) return;

    this.#leaveVia = via;
    await room.disconnect("left");
  }

  async end(request: () => Promise<void>) {
    const room = this.#room;

    if (room === null || !LIVE_PHASES.has(room.phase)) return;

    this.#leaveVia = isLastMember(room.participants) ? "ended_as_last_member" : null;

    try {
      await request();
    } catch (error) {
      this.#leaveVia = null;
      throw error;
    }

    if (LIVE_PHASES.has(room.phase)) await room.disconnect("ended");
  }

  async rejoin(fetchCredentials: () => Promise<CallCredentials>) {
    await this.#room?.rejoin(fetchCredentials);
  }

  destroy() {
    this.#destroyed = true;
    this.#preview.destroy();
    void this.leave("navigation");
  }

  #capture(send: (callId: string) => void) {
    const callId = this.#options.callId();

    if (callId !== null) send(callId);
  }

  #via(name: CallShortcut): CallControlVia {
    const via = this.#shortcut === name ? "shortcut" : "control_bar";

    this.#shortcut = null;

    return via;
  }

  #trackPanelOpened() {
    const via = this.#via("panel");

    this.#capture((callId) =>
      analytics.capture("call_panel_opened", { call_id: callId, tab: this.#panelTab, via }),
    );
  }

  #trackLeft(reason: CallDisconnectReason, durationMs: number) {
    const leftVia = this.#leaveVia ?? LEFT_VIA[reason];
    const joined = this.#joined;

    this.#leaveVia = null;
    this.#joined = false;

    if (!joined) return;

    this.#capture((callId) =>
      analytics.capture("call_left", {
        call_id: callId,
        participant_kind: this.#options.participantKind,
        duration_seconds: Math.round(durationMs / 1000),
        left_via: leftVia,
      }),
    );
  }

  #track(event: CallRoomEvent) {
    switch (event.type) {
      case "joined":
        this.#joined = true;
        return;
      case "left":
        this.#trackLeft(event.reason, event.durationMs);
        return;
      case "reconnectFinished":
        this.#capture((callId) =>
          analytics.capture("call_reconnect_finished", {
            call_id: callId,
            outcome: event.outcome === "reconnected" ? "recovered" : "dropped",
            duration_ms: event.durationMs,
          }),
        );
        return;
      case "audioUnblocked":
        this.#capture((callId) => analytics.capture("call_audio_unblocked", { call_id: callId }));
        return;
      case "steppedOut":
        this.#capture((callId) =>
          analytics.capture("call_stepped_out", { call_id: callId, minutes: event.minutes }),
        );
        return;
      case "returned":
        this.#capture((callId) =>
          analytics.capture("call_returned", {
            call_id: callId,
            away_seconds: event.awaySeconds,
          }),
        );
        return;
      case "screenShareToggled": {
        const via = this.#via("screenShare");

        this.#capture((callId) =>
          analytics.capture("call_screen_share_toggled", {
            call_id: callId,
            enabled: event.enabled,
            via,
          }),
        );
      }
    }
  }
}
