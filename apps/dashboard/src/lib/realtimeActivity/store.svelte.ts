import type { ActivitySnapshot, ActivityState, TypingScope } from "@reintersect/effect/schema";
import {
  activityScopeKey,
  OBSERVED_ACTIVITY_POSTS_CAP,
  WATCHED_ACTIVITY_TYPING_SCOPES_CAP,
} from "@reintersect/effect/schema";
import { Duration, Effect } from "effect";
import { createContext, onDestroy } from "svelte";
import { dev } from "$app/environment";
import { RealtimeActivityConnection } from "$lib/realtimeActivity/connection";

const ACTIVITY_STATE_RESEND_DELAY = Duration.seconds(2);
const TYPING_REFRESH = Duration.seconds(2);
const TYPING_IDLE = Duration.seconds(5);
const IDLE_CLOSE = Duration.seconds(10);
const MIN_TYPING_DISPLAY = Duration.seconds(1);
const USER_IDLE_TIMEOUT = Duration.minutes(1);

const USER_ACTIVITY_EVENTS = ["click", "keydown", "mousemove", "scroll", "touchmove"] as const;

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
  const previous = counts.get(key) ?? 0;
  counts.set(key, previous + 1);
  return previous === 0;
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
  #activityStateResendTimer: ReturnType<typeof setTimeout> | null = null;
  #activeTyping: ActiveTypingState | null = null;
  #closeTimer: ReturnType<typeof setTimeout> | null = null;
  #focusBlurTimer: ReturnType<typeof setTimeout> | null = null;
  #focused = document.visibilityState === "visible" && document.hasFocus();
  #userIdle = false;
  #userIdleTimer: ReturnType<typeof setTimeout> | null = null;
  #connection = new RealtimeActivityConnection({
    getDesiredState: () => this.#desiredState,
    hasDesiredState: () => this.#hasDesiredState,
    onListenerReady: () => this.#handleListenerReady(),
    onSnapshot: (snapshot) => this.#handleSnapshot(snapshot),
    onStreamClosed: () => this.#handleStreamClosed(),
  });
  #observedPostRefs = new Map<string, number>();
  #warnedObservedPostCap = false;
  #warnedTypingScopeCap = false;
  #notificationStreamReady = false;
  #selfMemberId: string | null = null;
  #typingClearTimers = new Map<string, ReturnType<typeof setTimeout>>();
  #typingFirstSeenAt = new Map<string, number>();
  #viewingAgentConversationRefs = new Map<string, number>();
  #viewingDmRefs = new Map<string, number>();
  #viewingPostRefs = new Map<string, number>();
  #watchedTypingRefs = new Map<string, number>();
  #watchedTypingScopes = new Map<string, TypingScope>();

  constructor() {
    document.addEventListener("visibilitychange", this.#handleVisibilityChange);
    window.addEventListener("blur", this.#handleBlur);
    window.addEventListener("focus", this.#handleFocus);
    for (const eventName of USER_ACTIVITY_EVENTS) {
      window.addEventListener(eventName, this.#handleUserActivity, { passive: true });
    }
    this.#restartUserIdleTimer();
  }

  dispose() {
    document.removeEventListener("visibilitychange", this.#handleVisibilityChange);
    window.removeEventListener("blur", this.#handleBlur);
    window.removeEventListener("focus", this.#handleFocus);
    for (const eventName of USER_ACTIVITY_EVENTS) {
      window.removeEventListener(eventName, this.#handleUserActivity);
    }

    if (this.#closeTimer) clearTimeout(this.#closeTimer);
    this.#closeTimer = null;
    if (this.#userIdleTimer) clearTimeout(this.#userIdleTimer);
    this.#userIdleTimer = null;
    if (this.#activityStateResendTimer) clearTimeout(this.#activityStateResendTimer);
    this.#activityStateResendTimer = null;
    this.#clearFocusBlurTimer();

    this.#clearActiveTyping();
    this.#clearSnapshots();
    this.#connection.dispose();
  }

  registerObservedPost(postId: string) {
    const overCap =
      !this.#observedPostRefs.has(postId) &&
      this.#observedPostRefs.size >= OBSERVED_ACTIVITY_POSTS_CAP;
    if (dev && overCap && !this.#warnedObservedPostCap) {
      this.#warnedObservedPostCap = true;
      console.warn("[realtimeActivity] Observed post cap reached; post will not be sent", postId);
    }
    if (dev && !overCap) this.#warnedObservedPostCap = false;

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

  registerViewingDm(memberId: string) {
    return this.#registerInterest(this.#viewingDmRefs, memberId);
  }

  registerViewingAgentConversation(conversationId: string) {
    return this.#registerInterest(this.#viewingAgentConversationRefs, conversationId);
  }

  /**
   * Focus may suppress Web Push only while the lossy foreground notification
   * stream has confirmed its Redis subscription is live.
   */
  setNotificationStreamReady(ready: boolean) {
    if (ready === this.#notificationStreamReady) return;

    this.#notificationStreamReady = ready;
    this.#queueActivityStateSend();
    if (this.#hasDesiredState) {
      this.#ensureConnected();
      return;
    }
    this.#scheduleIdleCloseIfUnused();
  }

  registerTypingScope(scope: TypingScope, selfMemberId: string) {
    this.#selfMemberId = selfMemberId;
    const key = activityScopeKey(scope, selfMemberId);

    if (
      !this.#watchedTypingRefs.has(key) &&
      this.#watchedTypingRefs.size >= WATCHED_ACTIVITY_TYPING_SCOPES_CAP
    ) {
      if (dev && !this.#warnedTypingScopeCap) {
        this.#warnedTypingScopeCap = true;
        console.warn("[realtimeActivity] Watched typing scope cap reached; ignoring scope", scope);
      }
      return () => {};
    }
    if (dev) this.#warnedTypingScopeCap = false;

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

  /** True after a minute without pointer, keyboard, or scroll activity. */
  get isUserIdle() {
    return this.#userIdle;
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
    const isNewInterest = incrementCount(refs, key);
    this.#queueActivityStateSend();
    if (isNewInterest) this.#scheduleActivityStateResend();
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
      this.#viewingDmRefs.size > 0 ||
      this.#viewingAgentConversationRefs.size > 0 ||
      this.#activeTyping !== null ||
      this.#focusLeaseActive
    );
  }

  // Idleness folds into the reported focus signal: an idle dashboard stops
  // hushing member-wide Web Push, so devices buzz when the user walks away.
  get #focusLeaseActive() {
    return this.#focused && !this.#userIdle && this.#notificationStreamReady;
  }

  get #currentViewingPostId(): string | null {
    const [first] = this.#viewingPostRefs.keys();
    return first ?? null;
  }

  get #currentViewingDmMemberId(): string | null {
    const [first] = this.#viewingDmRefs.keys();
    return first ?? null;
  }

  get #currentViewingAgentConversationId(): string | null {
    const [first] = this.#viewingAgentConversationRefs.keys();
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

  #clearFocusBlurTimer() {
    if (this.#focusBlurTimer) clearTimeout(this.#focusBlurTimer);
    this.#focusBlurTimer = null;
  }

  #restartUserIdleTimer() {
    if (this.#userIdleTimer) clearTimeout(this.#userIdleTimer);
    this.#userIdleTimer = setTimeout(() => {
      this.#userIdleTimer = null;
      this.#userIdle = true;
      this.#queueActivityStateSend();
      this.#scheduleIdleCloseIfUnused();
    }, Duration.toMillis(USER_IDLE_TIMEOUT));
  }

  #handleUserActivity = () => {
    this.#restartUserIdleTimer();
    if (!this.#userIdle) return;

    this.#userIdle = false;
    this.#queueActivityStateSend();
    if (this.#hasDesiredState) this.#ensureConnected();
  };

  #handleVisibilityChange = () => {
    this.#focused = document.visibilityState === "visible" && document.hasFocus();
    if (this.#focused) this.#handleUserActivity();
    this.#queueActivityStateSend();
    if (this.#hasDesiredState) {
      this.#ensureConnected();
      return;
    }
    this.#scheduleIdleCloseIfUnused();
  };

  // Regaining focus counts as activity: alt-tabbing back produces no pointer
  // or keyboard event, and a visibly used dashboard must never stay idle.
  #handleFocus = () => {
    this.#clearFocusBlurTimer();
    this.#handleUserActivity();
    if (this.#focused) return;

    this.#focused = document.visibilityState === "visible" && document.hasFocus();
    if (!this.#focused) return;

    if (this.#hasDesiredState) this.#ensureConnected();
    this.#queueActivityStateSend();
  };

  // Defer the blur check so focus entering a same-page iframe does not briefly
  // report the dashboard as unfocused while document.hasFocus() remains true.
  #handleBlur = () => {
    this.#clearFocusBlurTimer();
    this.#focusBlurTimer = setTimeout(() => {
      this.#focusBlurTimer = null;
      const focused = document.visibilityState === "visible" && document.hasFocus();
      if (focused === this.#focused) return;

      this.#focused = focused;
      this.#queueActivityStateSend();
      this.#scheduleIdleCloseIfUnused();
    }, 0);
  };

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
      focused: this.#focusLeaseActive,
      observedPostIds: this.#observedPostIds,
      watchedTypingScopes: firstN(
        this.#watchedTypingScopes.values(),
        WATCHED_ACTIVITY_TYPING_SCOPES_CAP,
      ),
      viewingPostId: document.visibilityState === "visible" ? this.#currentViewingPostId : null,
      viewingDmMemberId: this.#focusLeaseActive ? this.#currentViewingDmMemberId : null,
      viewingAgentConversationId: this.#focusLeaseActive
        ? this.#currentViewingAgentConversationId
        : null,
    };
  }

  #scheduleActivityStateResend = () => {
    if (this.#activityStateResendTimer) return;
    this.#activityStateResendTimer = setTimeout(() => {
      this.#activityStateResendTimer = null;
      this.#queueActivityStateSend();
    }, Duration.toMillis(ACTIVITY_STATE_RESEND_DELAY));
  };

  #sendActivityState = () => {
    const desiredState = this.#desiredState;
    const offered = this.#connection.runRpc((client) =>
      client("SetActivityState", desiredState).pipe(
        Effect.tapError(() => Effect.sync(this.#scheduleActivityStateResend)),
      ),
    );

    if (!offered) this.#activityStateSendPending = true;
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
