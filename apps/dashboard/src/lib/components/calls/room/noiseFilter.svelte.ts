import type { KrispNoiseFilterProcessor } from "@livekit/krisp-noise-filter";
import type { LocalTrackPublication, Room } from "livekit-client";
import type { NoiseFilterState } from "$lib/components/calls/types";
import type { NoiseFilterFactory, NoiseFilterLoader } from "./roomFactory";

const isMicrophone = (publication: LocalTrackPublication) => {
  const source: string = publication.source;

  return source === "microphone";
};

export class CallNoiseFilter {
  readonly #loader: NoiseFilterLoader;
  #factory: Promise<NoiseFilterFactory | null> | null = null;
  #processor: KrispNoiseFilterProcessor | null = null;
  #supported = $state(false);
  #on = $state(true);

  constructor(loader: NoiseFilterLoader) {
    this.#loader = loader;
  }

  get supported() {
    return this.#supported;
  }

  get state(): NoiseFilterState {
    if (!this.#supported) return "unsupported";

    return this.#on ? "on" : "off";
  }

  async detect() {
    this.#supported = (await this.#load()) !== null;
  }

  async attach(publication: LocalTrackPublication) {
    if (!isMicrophone(publication)) return;

    const track = publication.audioTrack;
    const createProcessor = await this.#load();

    if (!this.#on || track === undefined || createProcessor === null) return;
    if (this.#processor !== null) return;

    try {
      const processor = createProcessor();
      this.#processor = processor;
      await track.setProcessor(processor);
    } catch {
      this.#processor = null;
      this.#supported = false;
    }
  }

  async set(on: boolean, room: Room | null) {
    const publication = [...(room?.localParticipant.trackPublications.values() ?? [])].find(
      isMicrophone,
    );

    this.#on = on;

    if (this.#processor !== null) {
      await this.#processor.setEnabled(on).catch(() => undefined);
      return;
    }

    if (publication !== undefined) await this.attach(publication);
  }

  reset() {
    this.#processor = null;
  }

  #load() {
    this.#factory ??= this.#loader().catch(() => null);

    return this.#factory;
  }
}
