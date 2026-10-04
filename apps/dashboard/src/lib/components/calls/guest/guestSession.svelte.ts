import type {
  CallPresentPerson,
  GuestCallApi,
  GuestCallState,
  GuestEntryDetails,
  GuestLobbyStatus,
} from "$lib/components/calls/types";
import { Option, Schema } from "effect";

export const GUEST_POLL_MS = 3000;

export const GUEST_SLOW_POLL_MS = 10_000;

export const GUEST_SLOW_AFTER_MS = 2 * 60_000;

export type GuestSessionStatus = "entry" | "entering" | GuestLobbyStatus | "joining" | "ready";

export type GuestSessionError = "enter" | "state" | "join";

export interface GuestEnterFailure {
  readonly kind: string;
  readonly reason?: string;
}

export interface GuestRoomCredentials {
  readonly url: string;
  readonly token: string;
  readonly identity: string;
}

type TimerHandle = ReturnType<typeof globalThis.setTimeout>;

export interface GuestTimers {
  setTimeout(callback: () => void, delayMs: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
}

type GuestStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

interface GuestSessionOptions {
  readonly api: GuestCallApi;
  readonly shareToken: string;
  readonly storage?: GuestStorage | null;
  readonly timers?: GuestTimers;
  readonly now?: () => number;
}

const StoredGuest = Schema.parseJson(
  Schema.Struct({ credential: Schema.String, participantId: Schema.String }),
);

const decodeStoredGuest = Schema.decodeUnknownOption(StoredGuest);

const encodeStoredGuest = Schema.encodeSync(StoredGuest);

const DEFAULT_TIMERS: GuestTimers = {
  setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  clearTimeout: (handle) => globalThis.clearTimeout(handle),
};

const sessionStorageOrNull = () => {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
};

const decodeApiFailure = Schema.decodeUnknownOption(
  Schema.Struct({
    failure: Schema.Struct({ kind: Schema.String, reason: Schema.optional(Schema.String) }),
  }),
);

const failureOf = (error: unknown): GuestEnterFailure | null =>
  Option.getOrNull(Option.map(decodeApiFailure(error), ({ failure }) => failure));

const isUnauthorized = (error: unknown) => failureOf(error)?.kind === "unauthorized";

const isLinkInvalid = (error: unknown) => failureOf(error)?.kind === "linkInvalid";

export class GuestSession {
  readonly #options: GuestSessionOptions;
  readonly #storage: GuestStorage | null;
  readonly #timers: GuestTimers;
  readonly #now: () => number;
  #status = $state<GuestSessionStatus>("entry");
  #error = $state<GuestSessionError | null>(null);
  #enterFailure = $state.raw<GuestEnterFailure | null>(null);
  #scheduledFor = $state<number | null>(null);
  #presentCount = $state(0);
  #present = $state.raw<readonly CallPresentPerson[]>([]);
  #waitedSeconds = $state(0);
  #credentials = $state.raw<GuestRoomCredentials | null>(null);
  #credential: string | null = null;
  #participantId: string | null = null;
  #waitingSince: number | null = null;
  #timer: TimerHandle | null = null;
  #destroyed = false;

  constructor(options: GuestSessionOptions) {
    this.#options = options;
    this.#storage = options.storage === undefined ? sessionStorageOrNull() : options.storage;
    this.#timers = options.timers ?? DEFAULT_TIMERS;
    this.#now = options.now ?? Date.now;

    const stored = decodeStoredGuest(this.#storage?.getItem(this.#storageKey) ?? "");

    if (Option.isSome(stored)) {
      this.#credential = stored.value.credential;
      this.#participantId = stored.value.participantId;
      this.#status = "lobby";
      void this.#poll();
    }
  }

  get status() {
    return this.#status;
  }

  get error() {
    return this.#error;
  }

  get enterFailure() {
    return this.#enterFailure;
  }

  get scheduledFor() {
    return this.#scheduledFor;
  }

  get presentCount() {
    return this.#presentCount;
  }

  get present() {
    return this.#present;
  }

  get waitedSeconds() {
    return this.#waitedSeconds;
  }

  get credentials() {
    return this.#credentials;
  }

  get participantId() {
    return this.#participantId;
  }

  get #storageKey() {
    return `reintersect.call.guest.${this.#options.shareToken}`;
  }

  #forgetCredential() {
    this.#credential = null;
    this.#participantId = null;
    this.#credentials = null;
    this.#storage?.removeItem(this.#storageKey);
    this.#status = "entry";
    this.#error = null;
    this.#enterFailure = null;
  }

  async enter(details: GuestEntryDetails) {
    this.#status = "entering";
    this.#error = null;
    this.#enterFailure = null;

    try {
      const { credential, participantId } = await this.#options.api.enter(details);
      this.#credential = credential;
      this.#participantId = participantId;
      this.#storage?.setItem(this.#storageKey, encodeStoredGuest({ credential, participantId }));
    } catch (error) {
      this.#status = "entry";
      this.#error = "enter";
      this.#enterFailure = failureOf(error);
      return;
    }

    await this.#poll();
  }

  resume() {
    if (this.#destroyed || this.#credential === null) return;

    this.#clearTimer();
    this.#credentials = null;
    this.#status = "joining";
    void this.#poll();
  }

  reset() {
    this.#clearTimer();
    this.#forgetCredential();
  }

  destroy() {
    this.#destroyed = true;
    this.#clearTimer();
  }

  async #poll() {
    const credential = this.#credential;

    this.#timer = null;

    if (this.#destroyed || credential === null) return;

    try {
      this.#apply(await this.#options.api.state(credential));
      this.#error = null;
    } catch (error) {
      if (isUnauthorized(error)) {
        this.#forgetCredential();
        return;
      }
      this.#error = "state";
      this.#schedule();
      return;
    }

    if (this.#status === "joinable") {
      await this.#join(credential);
      return;
    }

    if (this.#status === "lobby" || this.#status === "scheduled") this.#schedule();
  }

  #apply(state: GuestCallState) {
    this.#status = state.status;
    this.#scheduledFor = state.scheduledFor;
    this.#presentCount = state.presentCount;
    this.#present = state.present;
  }

  async #join(credential: string) {
    this.#status = "joining";

    try {
      const first = await this.#options.api.join(credential);
      const result = "url" in first ? first : await this.#options.api.join(credential);

      if ("url" in result) {
        this.#credentials = result;
        this.#status = "ready";
        return;
      }
    } catch (error) {
      if (isLinkInvalid(error)) {
        this.#status = "ended";
        return;
      }

      this.#error = "join";
    }

    this.#status = "lobby";
    this.#schedule();
  }

  #schedule() {
    if (this.#destroyed) return;

    const now = this.#now();

    this.#waitingSince ??= now;
    this.#waitedSeconds = Math.floor((now - this.#waitingSince) / 1000);

    const delayMs =
      now - this.#waitingSince >= GUEST_SLOW_AFTER_MS ? GUEST_SLOW_POLL_MS : GUEST_POLL_MS;

    this.#clearTimer();
    this.#timer = this.#timers.setTimeout(() => void this.#poll(), delayMs);
  }

  #clearTimer() {
    if (this.#timer !== null) this.#timers.clearTimeout(this.#timer);

    this.#timer = null;
  }
}
