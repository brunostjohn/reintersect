// i18n-ignore-file: Storybook fixture data, never rendered by the app

import type { JSONContent } from "@tiptap/core";
import type {
  CallCapabilities,
  CallDeviceError,
  CallDeviceKind,
  CallDevices,
  CallDisconnectReason,
  CallLocalState,
  CallPhase,
  CallRoomView,
  CallScreenShare,
  CallSystemNotice,
} from "$lib/components/calls/room/types";
import type {
  CallAgenda,
  CallAwayState,
  CallCatchUp,
  CallChatMessage,
  CallConnectionQuality,
  CallDoIt,
  CallEcho,
  CallHeadline,
  CallListenerState,
  CallLiveItem,
  CallMoment,
  CallNudgeOutcome,
  CallOffRecord,
  CallParticipantView,
  CallTopics,
  CallTrackVoices,
  CallTranscriptLine,
  CallVoice,
} from "$lib/components/calls/types";
import { chatAuthorOf, reduceCallChat } from "$lib/components/calls/room/callChat";
import { catchUpFor } from "$lib/components/calls/room/catchUp";
import { newerAgenda } from "$lib/components/calls/room/liveAgenda";
import { mergeDoIts } from "$lib/components/calls/room/liveDoIts";
import { prependEcho } from "$lib/components/calls/room/liveEchoes";
import {
  dismissedItem,
  itemFor,
  newerTopics,
  reassignedItem,
  upsertItem,
} from "$lib/components/calls/room/liveItems";
import { mergeMoments } from "$lib/components/calls/room/liveMoments";
import { renameVoiceLines, upsertVoice } from "$lib/components/calls/room/liveSpeakers";
import { reduceTranscript } from "$lib/components/calls/room/transcriptBuffer";
import { STORY_DEVICES, STORY_NOW } from "./fixtures";

export interface FakeCallRoomInit {
  readonly phase?: CallPhase;
  readonly participants?: readonly CallParticipantView[];
  readonly local?: Partial<CallLocalState>;
  readonly devices?: CallDevices;
  readonly chat?: readonly CallChatMessage[];
  readonly screenShare?: CallScreenShare | null;
  readonly pinnedIdentity?: string | null;
  readonly canPlaybackAudio?: boolean;
  readonly disconnectReason?: CallDisconnectReason | null;
  readonly systemNotice?: CallSystemNotice | null;
  readonly capabilities?: Partial<CallCapabilities>;
  readonly transcript?: readonly CallTranscriptLine[];
  readonly echoes?: readonly CallEcho[];
  readonly listener?: CallListenerState | null;
  readonly headline?: CallHeadline | null;
  readonly moments?: readonly CallMoment[];
  readonly agenda?: CallAgenda | null;
  readonly doIts?: readonly CallDoIt[];
  readonly items?: readonly CallLiveItem[];
  readonly topics?: CallTopics | null;
  readonly away?: CallAwayState | null;
  readonly returnedCatchUp?: CallCatchUp | null;
  readonly nudgeOutcome?: CallNudgeOutcome;
  readonly timelineOriginMs?: number;
  readonly offRecord?: CallOffRecord | null;
  readonly voices?: readonly CallVoice[];
  readonly trackModes?: readonly CallTrackVoices[] | null;
  readonly roomDevice?: boolean;
  readonly micSubscribed?: boolean;
  readonly joinedAtMs?: number | null;
}

const OFF_RECORD_DELAY_MS = 600;

const DEFAULT_CAPABILITIES: CallCapabilities = {
  screenShare: true,
  speakerSelect: true,
  noiseFilter: true,
};

export class FakeCallRoom implements CallRoomView {
  phase = $state<CallPhase>("connected");
  participants = $state.raw<readonly CallParticipantView[]>([]);
  local = $state.raw<CallLocalState>({
    identity: "member:self",
    micEnabled: true,
    camEnabled: true,
    screenShareEnabled: false,
    isSpeaking: false,
    noiseFilter: "on",
  });
  devices = $state.raw<CallDevices>(STORY_DEVICES);
  chat = $state.raw<readonly CallChatMessage[]>([]);
  screenShare = $state.raw<CallScreenShare | null>(null);
  pinnedIdentity = $state<string | null>(null);
  canPlaybackAudio = $state(true);
  connectionQuality = $state<CallConnectionQuality>("good");
  disconnectReason = $state<CallDisconnectReason | null>(null);
  joinedAtMs = $state<number | null>(Date.now() - 12 * 60_000 - 34_000);
  systemNotice = $state.raw<CallSystemNotice | null>(null);
  deviceError = $state.raw<CallDeviceError | null>(null);
  capabilities = $state.raw<CallCapabilities>(DEFAULT_CAPABILITIES);
  transcript = $state.raw<readonly CallTranscriptLine[]>([]);
  echoes = $state.raw<readonly CallEcho[]>([]);
  listener = $state<CallListenerState | null>(null);
  seededEchoIds = $state.raw<ReadonlySet<string>>(new Set());
  headline = $state.raw<CallHeadline | null>(null);
  moments = $state.raw<readonly CallMoment[]>([]);
  agenda = $state.raw<CallAgenda | null>(null);
  doIts = $state.raw<readonly CallDoIt[]>([]);
  items = $state.raw<readonly CallLiveItem[]>([]);
  topics = $state.raw<CallTopics | null>(null);
  away = $state.raw<CallAwayState | null>(null);
  returnedCatchUp = $state.raw<CallCatchUp | null>(null);
  nudgeOutcome = $state<CallNudgeOutcome>("sent");
  offRecord = $state.raw<CallOffRecord | null>(null);
  voices = $state.raw<readonly CallVoice[]>([]);
  trackModes = $state.raw<readonly CallTrackVoices[] | null>(null);
  roomDevice = $state(false);
  micSubscribed = $state(false);
  readonly timelineOriginMs: number;

  constructor(init: FakeCallRoomInit = {}) {
    this.phase = init.phase ?? "connected";
    this.participants = init.participants ?? [];
    this.local = { ...this.local, ...init.local };
    this.devices = init.devices ?? STORY_DEVICES;
    this.chat = init.chat ?? [];
    this.screenShare = init.screenShare ?? null;
    this.pinnedIdentity = init.pinnedIdentity ?? null;
    this.canPlaybackAudio = init.canPlaybackAudio ?? true;
    this.disconnectReason = init.disconnectReason ?? null;
    this.systemNotice = init.systemNotice ?? null;
    this.capabilities = { ...DEFAULT_CAPABILITIES, ...init.capabilities };
    this.transcript = init.transcript ?? [];
    this.echoes = init.echoes ?? [];
    this.seededEchoIds = new Set(this.echoes.map(({ id }) => id));
    this.listener = init.listener ?? null;
    this.headline = init.headline ?? null;
    this.moments = init.moments ?? [];
    this.agenda = init.agenda ?? null;
    this.doIts = init.doIts ?? [];
    this.items = init.items ?? [];
    this.topics = init.topics ?? null;
    this.away = init.away ?? null;
    this.returnedCatchUp = init.returnedCatchUp ?? null;
    this.nudgeOutcome = init.nudgeOutcome ?? "sent";
    this.timelineOriginMs = init.timelineOriginMs ?? Date.now() - 30 * 60_000;
    this.offRecord = init.offRecord ?? null;
    this.voices = init.voices ?? [];
    this.trackModes = init.trackModes ?? null;
    this.roomDevice = init.roomDevice ?? false;
    this.micSubscribed = init.micSubscribed ?? false;
    this.joinedAtMs = init.joinedAtMs === undefined ? this.joinedAtMs : init.joinedAtMs;
    this.transcript = renameVoiceLines(this.transcript, this.voices);
  }

  pushVoice = (voice: CallVoice) => {
    this.voices = upsertVoice(this.voices, voice);
    this.transcript = renameVoiceLines(this.transcript, this.voices);
  };

  pushMoment = (moment: CallMoment) => {
    this.moments = mergeMoments(this.moments, [moment]);
  };

  setAgenda = (agenda: CallAgenda | null) => {
    this.agenda = newerAgenda(this.agenda, agenda);
  };

  pushDoIt = (doIt: CallDoIt) => {
    this.doIts = mergeDoIts(this.doIts, [doIt]);
  };

  setHeadline = (headline: CallHeadline | null) => {
    this.headline = headline;
  };

  pushItem = (item: CallLiveItem) => {
    this.items = upsertItem(this.items, item);
  };

  setTopics = (topics: CallTopics | null) => {
    this.topics = newerTopics(this.topics, topics);
  };

  dismissItem = (itemId: string) => {
    const item = itemFor(this.items, itemId);

    if (item !== null) this.items = upsertItem(this.items, dismissedItem(item));

    return Promise.resolve();
  };

  reassignItem = (itemId: string, identity: string) => {
    const item = itemFor(this.items, itemId);
    const owner = this.participants.find((participant) => participant.identity === identity);

    if (item !== null && owner !== undefined) {
      this.items = upsertItem(this.items, reassignedItem(item, { identity, name: owner.name }));
    }

    return Promise.resolve();
  };

  stepOut = (untilMs: number) => {
    this.away = { untilMs, sinceMs: this.away?.sinceMs ?? Date.now() };
    this.returnedCatchUp = null;
    this.local = { ...this.local, micEnabled: false, camEnabled: false };
  };

  comeBack = () => {
    const { away } = this;

    if (away === null) return;

    this.away = null;
    this.returnedCatchUp = catchUpFor({
      items: this.items,
      headline: this.headline,
      fromMs: away.sinceMs - this.timelineOriginMs,
      toMs: Date.now() - this.timelineOriginMs,
      selfMemberId: this.local.identity.replace(/^member:/u, ""),
      listenerStates: this.listener === null ? [] : [this.listener],
    });
  };

  dismissCatchUp = () => {
    this.returnedCatchUp = null;
  };

  setNudgeOutcome = (outcome: CallNudgeOutcome) => {
    this.nudgeOutcome = outcome;
  };

  nudge = (_memberId: string) => Promise.resolve(this.nudgeOutcome);

  pushSegment = (segment: CallTranscriptLine) => {
    this.transcript = renameVoiceLines(reduceTranscript(this.transcript, segment), this.voices);
  };

  pushEcho = (echo: CallEcho) => {
    this.echoes = prependEcho(this.echoes, echo);
  };

  setListener = (listener: CallListenerState | null) => {
    this.listener = listener;
  };

  setOffRecord = (offRecord: boolean) =>
    new Promise<void>((resolve) => {
      setTimeout(() => {
        const self = this.participants.find(({ isLocal }) => isLocal);

        this.offRecord = offRecord ? { since: Date.now(), byName: self?.name ?? null } : null;
        resolve();
      }, OFF_RECORD_DELAY_MS);
    });

  finishEnded = () => {
    this.disconnectReason = "ended";
    this.phase = "ended";
  };

  toggleMic = () => {
    this.local = { ...this.local, micEnabled: !this.local.micEnabled };

    return Promise.resolve();
  };

  toggleCamera = () => {
    this.local = { ...this.local, camEnabled: !this.local.camEnabled };

    return Promise.resolve();
  };

  toggleScreenShare = () => {
    this.local = { ...this.local, screenShareEnabled: !this.local.screenShareEnabled };

    return Promise.resolve();
  };

  switchDevice = (kind: CallDeviceKind, deviceId: string) => {
    this.devices = { ...this.devices, active: { ...this.devices.active, [kind]: deviceId } };

    return Promise.resolve();
  };

  startAudio = () => {
    this.canPlaybackAudio = true;

    return Promise.resolve();
  };

  pin = (identity: string | null) => {
    this.pinnedIdentity = identity;
  };

  sendChat = (body: JSONContent) => {
    this.chat = [
      ...this.chat,
      {
        id: `story-${this.chat.length}`,
        ...chatAuthorOf({
          identity: this.local.identity,
          participantId: undefined,
          self: { name: "Ada Lovelace", image: null },
        }),
        body,
        createdAt: STORY_NOW,
        reactions: [],
      },
    ];

    return Promise.resolve(true);
  };

  reactChat: CallRoomView["reactChat"] = (messageId, emoji) => {
    this.chat = reduceCallChat(this.chat, {
      type: "reaction_toggled",
      messageId,
      identity: this.local.identity,
      emoji,
    });

    return Promise.resolve();
  };

  retryChat = (id: string) => {
    this.chat = this.chat.map((message) =>
      message.id === id ? { ...message, failed: false, pending: false } : message,
    );

    return Promise.resolve();
  };

  setNoiseFilter = (on: boolean) => {
    this.local = { ...this.local, noiseFilter: on ? "on" : "off" };

    return Promise.resolve();
  };

  dismissSystemNotice = () => {
    this.systemNotice = null;
  };
}
