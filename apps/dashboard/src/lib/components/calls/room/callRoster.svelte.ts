import type { Participant, Room } from "livekit-client";
import type { CallLocalState, CallProfile, NoiseFilterState } from "$lib/components/calls/types";
import type { CallNamePerspective } from "./types";
import { externalWorkspaceOf, isPersonParticipant, toParticipantView } from "./participantView";

export interface CallRosterOptions {
  readonly profiles: () => ReadonlyMap<string, CallProfile>;
  readonly noiseFilter: () => NoiseFilterState;
  readonly memberWorkspace?: () => string | null;
}

interface RoomFrame {
  readonly participants: readonly Participant[];
  readonly speaking: ReadonlySet<string>;
  readonly localIdentity: string;
  readonly homeWorkspace: string | null;
}

const frameOf = (room: Room): RoomFrame => ({
  participants: [room.localParticipant, ...room.remoteParticipants.values()].filter(
    isPersonParticipant,
  ),
  speaking: new Set(room.activeSpeakers.map(({ identity }) => identity)),
  localIdentity: room.localParticipant.identity,
  homeWorkspace: externalWorkspaceOf(room.localParticipant),
});

export class CallRoster {
  readonly #options: CallRosterOptions;
  #frame = $state.raw<RoomFrame | null>(null);
  #pinned = $state<string | null>(null);

  readonly #perspective = $derived.by(
    (): CallNamePerspective => ({
      memberWorkspace: this.#options.memberWorkspace?.() ?? null,
      homeWorkspace: this.#frame?.homeWorkspace ?? null,
    }),
  );

  readonly #participants = $derived.by(() => {
    const frame = this.#frame;

    if (frame === null) return [];

    const profiles = this.#options.profiles();
    const perspective = this.#perspective;

    return frame.participants.map((participant) =>
      toParticipantView({
        participant,
        localIdentity: frame.localIdentity,
        profiles,
        speakingIdentities: frame.speaking,
        perspective,
      }),
    );
  });

  readonly #self = $derived(this.#participants.find(({ isLocal }) => isLocal));

  readonly #local = $derived.by(
    (): CallLocalState => ({
      identity: this.#self?.identity ?? "",
      micEnabled: this.#self?.micEnabled ?? false,
      camEnabled: this.#self?.camEnabled ?? false,
      screenShareEnabled: (this.#self?.screenTrack ?? null) !== null,
      isSpeaking: this.#self?.isSpeaking ?? false,
      noiseFilter: this.#options.noiseFilter(),
    }),
  );

  readonly #screenShare = $derived.by(() => {
    const presenter = this.#participants.find(({ screenTrack }) => screenTrack !== null);

    return presenter?.screenTrack
      ? { identity: presenter.identity, track: presenter.screenTrack }
      : null;
  });

  constructor(options: CallRosterOptions) {
    this.#options = options;
  }

  get participants() {
    return this.#participants;
  }

  get perspective() {
    return this.#perspective;
  }

  get self() {
    return this.#self;
  }

  get local() {
    return this.#local;
  }

  get screenShare() {
    return this.#screenShare;
  }

  get pinnedIdentity() {
    const pinned = this.#pinned;

    return this.#participants.some(({ identity }) => identity === pinned) ? pinned : null;
  }

  pin(identity: string | null) {
    this.#pinned = identity;
  }

  refresh(room: Room | null) {
    this.#frame = room === null ? null : frameOf(room);
  }
}
