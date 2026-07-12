import type { ActivitySnapshot, ActivityState, TypingScope } from "@reintersect/effect/schema";
import {
  activityScopeKey,
  OBSERVED_ACTIVITY_POSTS_CAP,
  WATCHED_ACTIVITY_TYPING_SCOPES_CAP,
} from "@reintersect/effect/schema";
import { Duration } from "effect";
import { createContext, onDestroy } from "svelte";
import { dev } from "$app/environment";
import { RealtimeActivityConnection } from "$lib/realtimeActivity/connection";

const TYPING_REFRESH = Duration.seconds(2);
const TYPING_IDLE = Duration.seconds(3);
const IDLE_CLOSE = Duration.seconds(10);
const MIN_TYPING_DISPLAY = Duration.seconds(1);

/**
 * The single typing scope this client is currently typing in. A user can only
 * type in one composer at a time, so pulsing a new scope stops the old one.
 */
interface ActiveTypingState {
  readonly key: string;
  readonly scope: TypingScope;
  idleTimer: ReturnType<typeof setTimeout> | null;
  lastSentAt: number | null;
}

const incrementCount = (counts: Map<string, number>, key: string) => {
  counts.set(key, (counts.get(key) ?? 0) + 1);
};

/** Returns true when the count reached zero and the key was removed. */
const decrementCount = (counts: Map<string, number>, key: string) => {
  const next = (counts.get(key) ?? 1) - 1;
  if (next <= 0) {
    counts.delete(key);
    return true;
  }

  counts.set(key, next);
  return false;
};

const firstN = <T>(iterable: Iterable<T>, limit: number) => {
  const items: T[] = [];
  for (const item of iterable) {
    if (items.length >= limit) break;
    items.push(item);
  }
  return items;
};

export class RealtimeActivityStore {
  #typingByScopeKey = $state<Record<string, string[]>>({});
  #viewersByPostId = $state<Record<string, string[]>>({});

  #activityStateSendPending = false;
  #activityStateSendQueued = false;
  #activeTyping: ActiveTypingState | null = null;
  #closeTimer: ReturnType<typeof setTimeout> | null = null;
  #connection = new RealtimeActivityConnection({
    getDesiredState: () => this.#desiredState,
    hasDesiredState: () => this.#hasDesiredState,
    onListenerReady: () => this.#handleListenerReady(),
    onSnapshot: (snapshot) => this.#handleSnapshot(snapshot),
    onStreamClosed: () => this.#handleStreamClosed(),
  });
  #observedPostRefs = new Map<string, number>();
  #selfMemberId: string | null = null;
  #typingClearTimers = new Map<string, ReturnType<typeof setTimeout>>();
  #typingFirstSeenAt = new Map<string, number>();
  #viewingPostRefs = new Map<string, number>();
  #watchedTypingRefs = new Map<string, number>();
  #watchedTypingScopes = new Map<string, TypingScope>();

  constructor() {
    document.addEventListener("visibilitychange", this.#queueActivityStateSend);
  }

  dispose() {
    document.removeEventListener("visibilitychange", this.#queueActivityStateSend);

    if (this.#closeTimer) clearTimeout(this.#closeTimer);
    this.#closeTimer = null;

    this.#clearActiveTyping();
    this.#clearSnapshots();
    this.#connection.dispose();
  }

  registerObservedPost(postId: string) {
    return this.#registerInterest(this.#observedPostRefs, postId, () => {
      delete this.#viewersByPostId[postId];
    });
  }

  registerViewingPost(postId: string) {
    if (dev && !this.#viewingPostRefs.has(postId) && this.#viewingPostRefs.size > 0) {
      console.warn(
        "[realtimeActivity] Multiple viewing posts registered; only the first is reported",
        { registered: [...this.#viewingPostRefs.keys()], ignored: postId },
      );
    }

    return this.#registerInterest(this.#viewingPostRefs, postId);
  }

  registerTypingScope(scope: TypingScope, selfMemberId: string) {
    this.#selfMemberId = selfMemberId;
    const key = activityScopeKey(scope, selfMemberId);

    if (
      !this.#watchedTypingRefs.has(key) &&
      this.#watchedTypingRefs.size >= WATCHED_ACTIVITY_TYPING_SCOPES_CAP
    ) {
      if (dev) {
        console.warn("[realtimeActivity] Watched typing scope cap reached; ignoring scope", scope);
      }
      return () => {};
    }

    this.#watchedTypingScopes.set(key, scope);
    return this.#registerInterest(this.#watchedTypingRefs, key, () => {
      this.#watchedTypingScopes.delete(key);
      this.#clearTypingSnapshot(key);
    });
  }

  getPostViewerMemberIds(postId: string) {
    return this.#viewersByPostId[postId] ?? [];
  }

  getTypers(scope: TypingScope, selfMemberId: string) {
    return this.#typingByScopeKey[activityScopeKey(scope, selfMemberId)] ?? [];
  }

  pulseTyping(scope: TypingScope, selfMemberId: string) {
    this.#selfMemberId = selfMemberId;
    const key = activityScopeKey(scope, selfMemberId);

    // A user can only type in one place at a time: switching scopes stops the old one.
    if (this.#activeTyping && this.#activeTyping.key !== key) {
      this.#stopActiveTyping();
    }

    const now = Date.now();
    let active = this.#activeTyping;

    if (!active) {
      active = {
        key,
        scope,
        idleTimer: null,
        lastSentAt: null,
      };
      this.#activeTyping = active;
    }

    this.#ensureConnected();
    if (
      active.lastSentAt === null ||
      now - active.lastSentAt >= Duration.toMillis(TYPING_REFRESH)
    ) {
      this.#sendActiveTypingPulse(active, now);
    }

    if (active.idleTimer) clearTimeout(active.idleTimer);
    active.idleTimer = setTimeout(
      () => this.stopTyping(scope, selfMemberId),
      Duration.toMillis(TYPING_IDLE),
    );
  }

  stopTyping(scope: TypingScope, selfMemberId: string) {
    const key = activityScopeKey(scope, selfMemberId);
    if (this.#activeTyping?.key !== key) return;

    this.#stopActiveTyping();
    this.#scheduleIdleCloseIfUnused();
  }

  /** Stops the active typing scope and tells the server. */
  #stopActiveTyping() {
    const active = this.#activeTyping;
    if (!active) return;

    this.#clearActiveTyping();
    this.#connection.runRpc((client) => client("StopTyping", { scope: active.scope }));
  }

  #sendActiveTypingPulse(active: ActiveTypingState, sentAt = Date.now()) {
    if (this.#activeTyping !== active) return false;
    const sent = this.#connection.runRpc((client) =>
      client("PulseTyping", { scope: active.scope }),
    );
    if (sent) active.lastSentAt = sentAt;
    return sent;
  }

  /** Drops the active typing scope locally without notifying the server. */
  #clearActiveTyping() {
    if (this.#activeTyping?.idleTimer) clearTimeout(this.#activeTyping.idleTimer);
    this.#activeTyping = null;
  }

  #registerInterest(refs: Map<string, number>, key: string, onRemoved?: () => void) {
    incrementCount(refs, key);
    this.#queueActivityStateSend();
    this.#ensureConnected();

    return () => {
      if (decrementCount(refs, key)) onRemoved?.();
      this.#queueActivityStateSend();
      this.#scheduleIdleCloseIfUnused();
    };
  }

  #clearTypingSnapshot(key: string) {
    const timer = this.#typingClearTimers.get(key);
    if (timer) clearTimeout(timer);
    this.#typingClearTimers.delete(key);
    this.#typingFirstSeenAt.delete(key);
    delete this.#typingByScopeKey[key];
  }

  #ensureConnected() {
    if (this.#closeTimer) clearTimeout(this.#closeTimer);
    this.#closeTimer = null;
    this.#connection.ensureConnected();
  }

  #handleSnapshot(snapshot: ActivitySnapshot) {
    if (snapshot.kind === "typingSnapshot") {
      this.#handleTypingSnapshot(snapshot.scope, snapshot.memberIds);
      return;
    }

    this.#viewersByPostId[snapshot.postId] = this.#filterSelfMemberId(snapshot.memberIds);
  }

  #handleStreamClosed() {
    this.#clearSnapshots();
    this.#clearActiveTyping();
  }

  #clearSnapshots() {
    for (const timer of this.#typingClearTimers.values()) clearTimeout(timer);
    this.#typingClearTimers.clear();
    this.#typingFirstSeenAt.clear();

    for (const key of Object.keys(this.#typingByScopeKey)) {
      delete this.#typingByScopeKey[key];
    }
    for (const postId of Object.keys(this.#viewersByPostId)) {
      delete this.#viewersByPostId[postId];
    }
  }

  #handleTypingSnapshot(scope: TypingScope, memberIds: ReadonlyArray<string>) {
    if (!this.#selfMemberId) return;

    const key = activityScopeKey(scope, this.#selfMemberId);
    if (!this.#watchedTypingScopes.has(key)) return;

    const filtered = this.#filterSelfMemberId(memberIds);
    const clearTimer = this.#typingClearTimers.get(key);
    if (clearTimer) clearTimeout(clearTimer);
    this.#typingClearTimers.delete(key);

    if (filtered.length > 0) {
      if (!this.#typingFirstSeenAt.has(key)) this.#typingFirstSeenAt.set(key, Date.now());
      this.#typingByScopeKey[key] = filtered;
      return;
    }

    if (!this.#typingByScopeKey[key]?.length) return;
    this.#scheduleMinDisplayClear(key);
  }

  /** Keep a just-emptied typing indicator visible briefly to avoid flicker. */
  #scheduleMinDisplayClear(key: string) {
    const firstSeenAt = this.#typingFirstSeenAt.get(key) ?? Date.now();
    const remaining = Duration.toMillis(MIN_TYPING_DISPLAY) - (Date.now() - firstSeenAt);
    if (remaining <= 0) {
      this.#clearTypingSnapshot(key);
      return;
    }
    this.#typingClearTimers.set(
      key,
      setTimeout(() => this.#clearTypingSnapshot(key), remaining),
    );
  }

  #filterSelfMemberId(memberIds: ReadonlyArray<string>) {
    if (!this.#selfMemberId) return [...memberIds];
    return memberIds.filter((memberId) => memberId !== this.#selfMemberId);
  }

  get #hasDesiredState() {
    return (
      this.#observedPostRefs.size > 0 ||
      this.#watchedTypingRefs.size > 0 ||
      this.#viewingPostRefs.size > 0 ||
      this.#activeTyping !== null
    );
  }

  get #currentViewingPostId(): string | null {
    const [first] = this.#viewingPostRefs.keys();
    return first ?? null;
  }

  get #observedPostIds() {
    return firstN(this.#observedPostRefs.keys(), OBSERVED_ACTIVITY_POSTS_CAP);
  }

  #scheduleIdleCloseIfUnused() {
    if (this.#hasDesiredState) return;
    if (this.#closeTimer) clearTimeout(this.#closeTimer);
    this.#closeTimer = setTimeout(
      () => this.#connection.disconnect(),
      Duration.toMillis(IDLE_CLOSE),
    );
  }

  #queueActivityStateSend = () => {
    if (this.#activityStateSendQueued) return;
    this.#activityStateSendQueued = true;
    queueMicrotask(() => {
      this.#activityStateSendQueued = false;
      this.#sendActivityState();
    });
  };

  get #desiredState(): ActivityState {
    return {
      observedPostIds: this.#observedPostIds,
      watchedTypingScopes: firstN(
        this.#watchedTypingScopes.values(),
        WATCHED_ACTIVITY_TYPING_SCOPES_CAP,
      ),
      viewingPostId: document.visibilityState === "visible" ? this.#currentViewingPostId : null,
    };
  }

  #sendActivityState = () => {
    const desiredState = this.#desiredState;
    if (!this.#connection.runRpc((client) => client("SetActivityState", desiredState))) {
      this.#activityStateSendPending = true;
    }
  };

  #flushPendingActivityState() {
    if (!this.#activityStateSendPending) return;
    this.#activityStateSendPending = false;
    this.#sendActivityState();
  }

  #handleListenerReady() {
    this.#flushPendingActivityState();
    const active = this.#activeTyping;
    if (active?.lastSentAt === null) this.#sendActiveTypingPulse(active);
  }
}

const [useRealtimeActivity, setStoreContext] = createContext<RealtimeActivityStore>();

/** Creates the store, owns its lifecycle, and provides it to descendants. */
export const setRealtimeActivityContext = () => {
  const store = new RealtimeActivityStore();
  onDestroy(() => store.dispose());
  return setStoreContext(store);
};

export { useRealtimeActivity };
