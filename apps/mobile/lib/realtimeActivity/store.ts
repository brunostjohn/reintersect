import type {
  ActivitySnapshot,
  ActivityState,
  TypingScope,
} from "@reintersect/effect/schema/realtimeActivity";
import type { AppStateStatus } from "react-native";
import {
  activityScopeKey,
  OBSERVED_ACTIVITY_POSTS_CAP,
  WATCHED_ACTIVITY_TYPING_SCOPES_CAP,
} from "@reintersect/effect/schema/realtimeActivity";
import { Duration } from "effect";
import { AppState } from "react-native";
import { dev } from "@/lib/constants";
import { RealtimeActivityConnection } from "./connection";

const TYPING_REFRESH = Duration.seconds(2);
const TYPING_IDLE = Duration.seconds(3);
const IDLE_CLOSE = Duration.seconds(10);
const MIN_TYPING_DISPLAY = Duration.seconds(1);

const EMPTY_MEMBER_IDS: ReadonlyArray<string> = [];

interface ActiveTypingState {
  readonly key: string;
  readonly scope: TypingScope;
  idleTimer: ReturnType<typeof setTimeout> | null;
  lastSentAt: number | null;
}

interface RealtimeActivityStoreOptions {
  readonly selfMemberId: string;
}

const incrementCount = (counts: Map<string, number>, key: string) => {
  counts.set(key, (counts.get(key) ?? 0) + 1);
};

const decrementAndDeleteAtZero = (counts: Map<string, number>, key: string) => {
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

const sameMemberIds = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
  a.length === b.length && a.every((memberId, index) => memberId === b[index]);

export class RealtimeActivityStore {
  #typingByScopeKey: Record<string, ReadonlyArray<string>> = {};
  #viewersByPostId: Record<string, ReadonlyArray<string>> = {};
  #listeners = new Set<() => void>();

  #activityStateSendPending = false;
  #activityStateSendQueued = false;
  #activeTyping: ActiveTypingState | null = null;
  #appStateSubscription: { remove: () => void };
  #closeTimer: ReturnType<typeof setTimeout> | null = null;
  #connection = new RealtimeActivityConnection({
    getDesiredState: () => this.#desiredState,
    hasDesiredState: () => this.#hasDesiredState,
    onListenerReady: () => this.#handleListenerReady(),
    onSnapshot: (snapshot) => this.#handleSnapshot(snapshot),
    onStreamClosed: () => this.#handleStreamClosed(),
  });
  #focused = AppState.currentState === "active";
  #observedPostRefs = new Map<string, number>();
  #selfMemberId: string;
  #typingClearTimers = new Map<string, ReturnType<typeof setTimeout>>();
  #typingFirstSeenAt = new Map<string, number>();
  #viewingDmRefs = new Map<string, number>();
  #viewingAgentConversationRefs = new Map<string, number>();
  #viewingPostRefs = new Map<string, number>();
  #watchedTypingRefs = new Map<string, number>();
  #watchedTypingScopes = new Map<string, TypingScope>();

  constructor(options: RealtimeActivityStoreOptions) {
    this.#selfMemberId = options.selfMemberId;
    this.#appStateSubscription = AppState.addEventListener("change", this.#handleAppStateChange);
  }

  dispose() {
    this.#appStateSubscription.remove();
    if (this.#closeTimer) clearTimeout(this.#closeTimer);
    this.#closeTimer = null;

    this.#clearActiveTypingLocally();
    this.#clearSnapshots();
    this.#connection.dispose();
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  scopeKey(scope: TypingScope) {
    return activityScopeKey(scope, this.#selfMemberId);
  }

  registerObservedPost(postId: string) {
    return this.#registerInterest(this.#observedPostRefs, postId, () => {
      this.#deleteViewersSnapshot(postId);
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

  registerTypingScope(scope: TypingScope) {
    const key = this.scopeKey(scope);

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
    return this.#viewersByPostId[postId] ?? EMPTY_MEMBER_IDS;
  }

  getTypers(scope: TypingScope) {
    return this.#typingByScopeKey[this.scopeKey(scope)] ?? EMPTY_MEMBER_IDS;
  }

  pulseTyping(scope: TypingScope) {
    const key = this.scopeKey(scope);

    if (this.#activeTyping && this.#activeTyping.key !== key) {
      this.#stopActiveTypingAndNotifyServer();
    }

    const now = Date.now();
    const active = this.#activeTyping ?? {
      key,
      scope,
      idleTimer: null,
      lastSentAt: null,
    };
    this.#activeTyping = active;

    this.#ensureConnected();
    if (
      active.lastSentAt === null ||
      now - active.lastSentAt >= Duration.toMillis(TYPING_REFRESH)
    ) {
      this.#sendActiveTypingPulse(active, now);
    }

    if (active.idleTimer) clearTimeout(active.idleTimer);
    active.idleTimer = setTimeout(() => this.stopTyping(scope), Duration.toMillis(TYPING_IDLE));
  }

  stopTyping(scope: TypingScope) {
    const key = this.scopeKey(scope);
    if (this.#activeTyping?.key !== key) return;

    this.#stopActiveTypingAndNotifyServer();
    this.#scheduleIdleCloseIfUnused();
  }

  #stopActiveTypingAndNotifyServer() {
    const active = this.#activeTyping;
    if (!active) return;

    this.#clearActiveTypingLocally();
    this.#connection.runRpc((client) => client.StopTyping({ scope: active.scope }));
  }

  #sendActiveTypingPulse(active: ActiveTypingState, sentAt = Date.now()) {
    if (this.#activeTyping !== active) return false;
    const sent = this.#connection.runRpc((client) => client.PulseTyping({ scope: active.scope }));
    if (sent) active.lastSentAt = sentAt;
    return sent;
  }

  #clearActiveTypingLocally() {
    if (this.#activeTyping?.idleTimer) clearTimeout(this.#activeTyping.idleTimer);
    this.#activeTyping = null;
  }

  #registerInterest(refs: Map<string, number>, key: string, onRemoved?: () => void) {
    incrementCount(refs, key);
    this.#queueActivityStateSend();
    this.#ensureConnected();

    return () => {
      if (decrementAndDeleteAtZero(refs, key)) onRemoved?.();
      this.#queueActivityStateSend();
      this.#scheduleIdleCloseIfUnused();
    };
  }

  #emit() {
    for (const listener of this.#listeners) listener();
  }

  #setTypersSnapshot(key: string, memberIds: ReadonlyArray<string>) {
    const previous = this.#typingByScopeKey[key];
    if (previous && sameMemberIds(previous, memberIds)) return;
    this.#typingByScopeKey[key] = memberIds;
    this.#emit();
  }

  #setViewersSnapshot(postId: string, memberIds: ReadonlyArray<string>) {
    const previous = this.#viewersByPostId[postId];
    if (previous && sameMemberIds(previous, memberIds)) return;
    this.#viewersByPostId[postId] = memberIds;
    this.#emit();
  }

  #deleteViewersSnapshot(postId: string) {
    if (!(postId in this.#viewersByPostId)) return;
    delete this.#viewersByPostId[postId];
    this.#emit();
  }

  #clearTypingSnapshot(key: string) {
    const timer = this.#typingClearTimers.get(key);
    if (timer) clearTimeout(timer);
    this.#typingClearTimers.delete(key);
    this.#typingFirstSeenAt.delete(key);
    if (!(key in this.#typingByScopeKey)) return;
    delete this.#typingByScopeKey[key];
    this.#emit();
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
    if (snapshot.kind !== "viewingSnapshot") return;

    this.#setViewersSnapshot(snapshot.postId, this.#filterSelfMemberId(snapshot.memberIds));
  }

  #handleStreamClosed() {
    this.#clearSnapshots();
    this.#clearActiveTypingLocally();
  }

  #clearSnapshots() {
    for (const timer of this.#typingClearTimers.values()) clearTimeout(timer);
    this.#typingClearTimers.clear();
    this.#typingFirstSeenAt.clear();

    const hadSnapshots =
      Object.keys(this.#typingByScopeKey).length > 0 ||
      Object.keys(this.#viewersByPostId).length > 0;
    this.#typingByScopeKey = {};
    this.#viewersByPostId = {};
    if (hadSnapshots) this.#emit();
  }

  #handleTypingSnapshot(scope: TypingScope, memberIds: ReadonlyArray<string>) {
    const key = this.scopeKey(scope);
    if (!this.#watchedTypingScopes.has(key)) return;

    const filtered = this.#filterSelfMemberId(memberIds);
    const clearTimer = this.#typingClearTimers.get(key);
    if (clearTimer) clearTimeout(clearTimer);
    this.#typingClearTimers.delete(key);

    if (filtered.length > 0) {
      if (!this.#typingFirstSeenAt.has(key)) this.#typingFirstSeenAt.set(key, Date.now());
      this.#setTypersSnapshot(key, filtered);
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
    return memberIds.filter((memberId) => memberId !== this.#selfMemberId);
  }

  get #hasDesiredState() {
    return (
      this.#observedPostRefs.size > 0 ||
      this.#watchedTypingRefs.size > 0 ||
      this.#viewingPostRefs.size > 0 ||
      this.#viewingDmRefs.size > 0 ||
      this.#viewingAgentConversationRefs.size > 0 ||
      this.#activeTyping !== null
    );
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

  #handleAppStateChange = (state: AppStateStatus) => {
    const focused = state === "active";
    if (focused === this.#focused) return;
    this.#focused = focused;

    if (!focused) {
      if (this.#closeTimer) clearTimeout(this.#closeTimer);
      this.#closeTimer = null;
      this.#clearActiveTypingLocally();
      this.#clearSnapshots();
      this.#connection.disconnect();
      return;
    }

    this.#queueActivityStateSend();
    if (this.#hasDesiredState) this.#ensureConnected();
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
      focused: this.#focused,
      observedPostIds: this.#observedPostIds,
      watchedTypingScopes: firstN(
        this.#watchedTypingScopes.values(),
        WATCHED_ACTIVITY_TYPING_SCOPES_CAP,
      ),
      viewingPostId: this.#focused ? this.#currentViewingPostId : null,
      viewingDmMemberId: this.#focused ? this.#currentViewingDmMemberId : null,
      viewingAgentConversationId: this.#focused ? this.#currentViewingAgentConversationId : null,
    };
  }

  #sendActivityState = () => {
    const desiredState = this.#desiredState;
    if (!this.#connection.runRpc((client) => client.SetActivityState(desiredState))) {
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
