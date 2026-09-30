import type {
  CallAgenda,
  CallDoIt,
  CallEcho,
  CallHeadline,
  CallListenerState,
  CallMoment,
  CallOffRecord,
  CallRoomApi,
  CallTranscriptLine,
} from "$lib/components/calls/types";
import { Array, Option } from "effect";
import { newerAgenda } from "./liveAgenda";
import { mergeDoIts } from "./liveDoIts";
import { appendEchoes, prependEcho, unknownEchoes } from "./liveEchoes";
import { mergeMoments, newerHeadline } from "./liveMoments";
import {
  AGENDA_TOPIC,
  DO_IT_TOPIC,
  decodeAgendaPayload,
  decodeDoItPayload,
  decodeEchoPayload,
  decodeHeadlinePayload,
  decodeListenerPayload,
  decodeMomentPayload,
  decodeRecordPayload,
  decodeTranscriptSegmentPayload,
  ECHO_TOPIC,
  HEADLINE_TOPIC,
  LISTENER_TOPIC,
  MOMENT_TOPIC,
  RECORD_TOPIC,
  TRANSCRIPT_TOPIC,
} from "./roomSignals";
import { reduceTranscript } from "./transcriptBuffer";

export class CallLiveStore {
  readonly #api: Pick<CallRoomApi, "loadLive">;
  #transcript = $state.raw<readonly CallTranscriptLine[]>([]);
  #echoes = $state.raw<readonly CallEcho[]>([]);
  #seededEchoIds = $state.raw<ReadonlySet<string>>(new Set());
  #listener = $state<CallListenerState | null>(null);
  #headline = $state.raw<CallHeadline | null>(null);
  #moments = $state.raw<readonly CallMoment[]>([]);
  #agenda = $state.raw<CallAgenda | null>(null);
  #doIts = $state.raw<readonly CallDoIt[]>([]);
  #offRecord = $state.raw<CallOffRecord | null | undefined>(undefined);

  constructor(api: Pick<CallRoomApi, "loadLive">) {
    this.#api = api;
  }

  get transcript() {
    return this.#transcript;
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

  get offRecord() {
    return this.#offRecord ?? null;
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
        this.#listener = decodeListenerPayload(payload) ?? this.#listener;
        return;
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
    }
  }

  async load() {
    const live = await this.#api.loadLive();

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
  }

  forgetRoom() {
    this.#listener = null;
    this.#offRecord = undefined;
  }
}
