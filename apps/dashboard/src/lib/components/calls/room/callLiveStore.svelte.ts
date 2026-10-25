import type {
  CallAgenda,
  CallDoIt,
  CallEcho,
  CallHeadline,
  CallListenerState,
  CallLiveItem,
  CallMoment,
  CallOffRecord,
  CallTopics,
  CallTrackVoices,
  CallTranscriptLine,
  CallVoice,
} from "$lib/components/calls/types";
import type { CallLiveStoreOptions } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { toast } from "svelte-sonner";
import { newerAgenda } from "./liveAgenda";
import { mergeDoIts } from "./liveDoIts";
import { appendEchoes, prependEcho, unknownEchoes } from "./liveEchoes";
import {
  dismissedItem,
  itemFor,
  mergeLoadedItems,
  newerTopics,
  reassignedItem,
  upsertItem,
} from "./liveItems";
import { mergeMoments, newerHeadline } from "./liveMoments";
import { renameVoiceLines, unattributedRoomLines, upsertVoice } from "./liveSpeakers";
import {
  AGENDA_TOPIC,
  DO_IT_TOPIC,
  decodeAgendaPayload,
  decodeDoItPayload,
  decodeEchoPayload,
  decodeHeadlinePayload,
  decodeItemPayload,
  decodeListenerPayload,
  decodeListenerVoicesPayload,
  decodeMomentPayload,
  decodeRecordPayload,
  decodeSpeakerPayload,
  decodeTopicsPayload,
  decodeTranscriptSegmentPayload,
  ECHO_TOPIC,
  HEADLINE_TOPIC,
  ITEM_TOPIC,
  LISTENER_TOPIC,
  MOMENT_TOPIC,
  RECORD_TOPIC,
  SPEAKER_TOPIC,
  TOPICS_TOPIC,
  TRANSCRIPT_TOPIC,
} from "./roomSignals";
import { reduceTranscript } from "./transcriptBuffer";

interface OptimisticItemOptions {
  readonly before: CallLiveItem;
  readonly optimistic: CallLiveItem;
  readonly request: () => Promise<void>;
  readonly failure: () => string;
}

export class CallLiveStore {
  readonly #options: CallLiveStoreOptions;
  #transcript = $state.raw<readonly CallTranscriptLine[]>([]);
  #echoes = $state.raw<readonly CallEcho[]>([]);
  #seededEchoIds = $state.raw<ReadonlySet<string>>(new Set());
  #listener = $state<CallListenerState | null>(null);
  #headline = $state.raw<CallHeadline | null>(null);
  #moments = $state.raw<readonly CallMoment[]>([]);
  #agenda = $state.raw<CallAgenda | null>(null);
  #doIts = $state.raw<readonly CallDoIt[]>([]);
  #items = $state.raw<readonly CallLiveItem[]>([]);
  #topics = $state.raw<CallTopics | null>(null);
  #offRecord = $state.raw<CallOffRecord | null | undefined>(undefined);
  #voices = $state.raw<readonly CallVoice[]>([]);
  #trackModes = $state.raw<readonly CallTrackVoices[] | null>(null);

  readonly #namedTranscript = $derived(
    unattributedRoomLines(renameVoiceLines(this.#transcript, this.#voices), this.#trackModes),
  );

  constructor(options: CallLiveStoreOptions) {
    this.#options = options;
  }

  get transcript() {
    return this.#namedTranscript;
  }

  get echoes() {
    return this.#echoes;
  }

  get listener() {
    return this.#listener;
  }

  get seededEchoIds() {
    return this.#seededEchoIds;
  }

  get headline() {
    return this.#headline;
  }

  get moments() {
    return this.#moments;
  }

  get agenda() {
    return this.#agenda;
  }

  get doIts() {
    return this.#doIts;
  }

  get items() {
    return this.#items;
  }

  get topics() {
    return this.#topics;
  }

  get offRecord() {
    return this.#offRecord ?? null;
  }

  get voices() {
    return this.#voices;
  }

  get trackModes() {
    return this.#trackModes;
  }

  #receiveListener(payload: Uint8Array) {
    this.#listener = decodeListenerPayload(payload) ?? this.#listener;
    this.#trackModes = decodeListenerVoicesPayload(payload) ?? this.#trackModes;
  }

  receive(payload: Uint8Array, topic: string | undefined) {
    switch (topic) {
      case TRANSCRIPT_TOPIC: {
        const segment = decodeTranscriptSegmentPayload(payload);

        if (segment !== null) this.#transcript = reduceTranscript(this.#transcript, segment);
        return;
      }
      case ECHO_TOPIC: {
        const echo = decodeEchoPayload(payload);

        if (echo !== null) this.#echoes = prependEcho(this.#echoes, echo);
        return;
      }
      case LISTENER_TOPIC:
        this.#receiveListener(payload);
        return;
      case SPEAKER_TOPIC: {
        const voice = decodeSpeakerPayload(payload);

        if (voice !== null) this.#voices = upsertVoice(this.#voices, voice);
        return;
      }
      case MOMENT_TOPIC: {
        const moment = decodeMomentPayload(payload);

        if (moment !== null) this.#moments = mergeMoments(this.#moments, [moment]);
        return;
      }
      case HEADLINE_TOPIC:
        this.#headline = newerHeadline(this.#headline, decodeHeadlinePayload(payload));
        return;
      case AGENDA_TOPIC:
        this.#agenda = newerAgenda(this.#agenda, decodeAgendaPayload(payload));
        return;
      case DO_IT_TOPIC: {
        const doIt = decodeDoItPayload(payload);

        if (doIt !== null) this.#doIts = mergeDoIts(this.#doIts, [doIt]);
        return;
      }
      case RECORD_TOPIC:
        this.#offRecord = Option.getOrElse(decodeRecordPayload(payload), () => this.#offRecord);
        return;
      case ITEM_TOPIC: {
        const item = decodeItemPayload(payload);

        if (item !== null) this.#items = upsertItem(this.#items, item);
        return;
      }
      case TOPICS_TOPIC:
        this.#topics = newerTopics(this.#topics, decodeTopicsPayload(payload));
        return;
    }
  }

  async load() {
    const live = (await this.#options.api.loadLive?.()) ?? null;

    if (live === null) return;

    const seeded = unknownEchoes(this.#echoes, live.echoes);
    const since = live.offRecordSince;

    if (this.#offRecord === undefined) {
      this.#offRecord = since === null ? null : { since, byName: null };
    }

    this.#listener ??= live.listener;
    this.#seededEchoIds = new Set([...this.#seededEchoIds, ...Array.map(seeded, ({ id }) => id)]);
    this.#echoes = appendEchoes(this.#echoes, seeded);
    this.#headline = newerHeadline(this.#headline, live.headline);
    this.#moments = mergeMoments(this.#moments, live.moments);
    this.#agenda = newerAgenda(this.#agenda, live.agenda);
    this.#doIts = mergeDoIts(this.#doIts, live.doIts);
    this.#items = mergeLoadedItems(this.#items, live.items);
    this.#topics = newerTopics(this.#topics, live.topics);
    this.#trackModes ??= live.voices;
    this.#voices = Array.reduce(live.speakers, this.#voices, upsertVoice);
  }

  dismissItem = async (itemId: string) => {
    const before = itemFor(this.#items, itemId);
    const dismiss = this.#options.api.dismissItem;

    if (before === null || before.status === "dismissed" || dismiss === undefined) return;

    await this.#optimistic({
      before,
      optimistic: dismissedItem(before),
      request: () => dismiss(itemId),
      failure: m.calls_stage_item_dismiss_failed,
    });
  };

  reassignItem = async (itemId: string, identity: string) => {
    const before = itemFor(this.#items, itemId);
    const reassign = this.#options.api.reassignItem;
    const owner = Array.findFirst(
      this.#options.participants(),
      (person) => person.identity === identity,
    );

    if (before === null || before.ownerIdentity === identity || reassign === undefined) return;

    await this.#optimistic({
      before,
      optimistic: Option.match(owner, {
        onNone: () => before,
        onSome: ({ name }) => reassignedItem(before, { identity, name }),
      }),
      request: () => reassign(itemId, identity),
      failure: m.calls_stage_item_reassign_failed,
    });
  };

  forgetRoom() {
    this.#listener = null;
    this.#offRecord = undefined;
    this.#items = [];
    this.#topics = null;
    this.#trackModes = null;
  }

  async #optimistic({ before, optimistic, request, failure }: OptimisticItemOptions) {
    this.#items = upsertItem(this.#items, optimistic);

    const saved = await request().then(
      () => true,
      () => false,
    );
    const untouched = itemFor(this.#items, optimistic.id) === optimistic;

    if (saved) return;
    if (untouched) this.#items = upsertItem(this.#items, before);

    toast.error(failure());
  }
}
