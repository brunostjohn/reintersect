import type {
  ActivitySnapshot,
  ActivityState,
  CircleViewing,
  TypingScope,
} from "@reintersect/effect/schema/realtimeActivity";
import type { AppStateStatus } from "react-native";
import {
  activityScopeKey,
  circleViewingKey,
  OBSERVED_ACTIVITY_POSTS_CAP,
  WATCHED_ACTIVITY_TYPING_SCOPES_CAP,
} from "@reintersect/effect/schema/realtimeActivity";
import { Duration } from "effect";
import { AppState } from "react-native";
import { dev } from "@/lib/constants";
import { RealtimeActivityConnection } from "./connection";
import { OnlinePresence } from "./onlinePresence";
import { decrementAndDeleteAtZero, firstN, firstOf, incrementCount } from "./refCounts";
import { EMPTY_MEMBER_IDS, sameMemberIds, TypingSnapshots } from "./typingSnapshots";

const TYPING_REFRESH = Duration.seconds(2);
const TYPING_IDLE = Duration.seconds(3);
const IDLE_CLOSE = Duration.seconds(10);

interface ActiveTypingState {
  readonly key: string;
  readonly scope: TypingScope;
  idleTimer: ReturnType<typeof setTimeout> | null;
  lastSentAt: number | null;
}

interface RealtimeActivityStoreOptions {
  readonly selfMemberId: string;
}

export class RealtimeActivityStore {
  #viewersByPostId: Record<string, ReadonlyArray<string>> = {};
  #listeners = new Set<() => void>();
  #typers = new TypingSnapshots(() => this.#emit());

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
  #presence = new OnlinePresence(() => this.#queueActivityStateSend());
  #selfMemberId: string;
  #viewingAgentConversationRefs = new Map<string, number>();
  #viewingCircleRefs = new Map<string, number>();
  #viewingCircles = new Map<string, CircleViewing>();
  #viewingDmRefs = new Map<string, number>();
  #viewingPostRefs = new Map<string, number>();
  #watchedTypingRefs = new Map<string, number>();
  #watchedTypingScopes = new Map<string, TypingScope>();

  constructor(options: RealtimeActivityStoreOptions) {
    this.#selfMemberId = options.selfMemberId;
    this.#appStateSubscription = AppState.addEventListener("change", this.#handleAppStateChange);
    if (this.#focused) this.#goOnline();
  }

  dispose() {
    this.#appStateSubscription.remove();
    if (this.#closeTimer) clearTimeout(this.#closeTimer);
    this.#closeTimer = null;

    this.#clearActiveTypingLocally();
    this.#clearSnapshots();
    this.#presence.dispose();
    this.#connection.dispose();
  }

  get presence() {
    return this.#presence;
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

  markActivity() {
    this.#presence.markActivity();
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

  registerViewingCircle(target: CircleViewing) {
    const key = circleViewingKey(target);

    this.#viewingCircles.set(key, target);
    return this.#registerInterest(this.#viewingCircleRefs, key, () => {
      this.#viewingCircles.delete(key);
    });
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
      this.#typers.clear(key);
    });
  }

  getPostViewerMemberIds(postId: string) {
    return this.#viewersByPostId[postId] ?? EMPTY_MEMBER_IDS;
  }

  getTypers(scope: TypingScope) {
    return this.#typers.get(this.scopeKey(scope));
  }

  pulseTyping(scope: TypingScope) {
    const key = this.scopeKey(scope);

    this.#presence.markActivity();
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

  #ensureConnected() {
    if (this.#closeTimer) clearTimeout(this.#closeTimer);
    this.#closeTimer = null;
    this.#connection.ensureConnected();
  }

  #handleSnapshot(snapshot: ActivitySnapshot) {
    if (snapshot.kind === "onlineSnapshot" || snapshot.kind === "onlineChanged") {
      this.#presence.apply(snapshot);
      return;
    }
    if (snapshot.kind === "typingSnapshot") {
      this.#handleTypingSnapshot(snapshot.scope, snapshot.memberIds);
      return;
    }

    this.#setViewersSnapshot(snapshot.postId, this.#filterSelfMemberId(snapshot.memberIds));
  }

  #handleStreamClosed() {
    this.#clearSnapshots();
    this.#clearActiveTypingLocally();
  }

  #clearSnapshots() {
    const hadTypers = this.#typers.clearAllSilently();
    const hadViewers = Object.keys(this.#viewersByPostId).length > 0;
    this.#viewersByPostId = {};
    if (hadTypers || hadViewers) this.#emit();
  }

  #handleTypingSnapshot(scope: TypingScope, memberIds: ReadonlyArray<string>) {
    const key = this.scopeKey(scope);
    if (!this.#watchedTypingScopes.has(key)) return;

    this.#typers.apply(key, this.#filterSelfMemberId(memberIds));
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
      this.#viewingCircleRefs.size > 0 ||
      this.#activeTyping !== null ||
      this.#presence.online
    );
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

  #goOnline() {
    this.#presence.markActivity();
    this.#presence.setOnline(true);
    this.#queueActivityStateSend();
    this.#ensureConnected();
  }

  #handleAppStateChange = (state: AppStateStatus) => {
    const focused = state === "active";
    if (focused === this.#focused) return;
    this.#focused = focused;

    if (focused) {
      this.#goOnline();
      return;
    }

    this.#presence.setOnline(false);
    if (this.#closeTimer) clearTimeout(this.#closeTimer);
    this.#closeTimer = null;
    this.#clearActiveTypingLocally();
    this.#clearSnapshots();
    this.#connection.disconnect();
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
      online: this.#presence.online,
      idle: this.#presence.idle,
      observedPostIds: this.#observedPostIds,
      watchedTypingScopes: firstN(
        this.#watchedTypingScopes.values(),
        WATCHED_ACTIVITY_TYPING_SCOPES_CAP,
      ),
      viewingPostId: this.#focused ? firstOf(this.#viewingPostRefs.keys()) : null,
      viewingCircle: this.#focused ? firstOf(this.#viewingCircles.values()) : null,
      viewingDmMemberId: this.#focused ? firstOf(this.#viewingDmRefs.keys()) : null,
      viewingAgentConversationId: this.#focused
        ? firstOf(this.#viewingAgentConversationRefs.keys())
        : null,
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
