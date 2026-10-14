import type { InviteToCallArgsSchema, RescheduleCallArgsSchema } from "@reintersect/zero/mutations";
import type { CallMirror } from "./callMirror";
import type { CallLinkSource, CallRecord, CallRsvpResponse } from "./callRecord";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { copyTextToClipboard, useInterval } from "@reintersect/ui";
import { mutators, queries } from "@reintersect/zero";
import { Array, Duration, Option, Order, pipe } from "effect";
import { getContext, setContext } from "svelte";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { useCirclePermissions } from "$lib/hooks/useCirclePermissions.svelte";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { isInJoinWindow } from "./callCardState";
import { guestCallUrl } from "./callPaths";

const POST_CALLS_STATE_CTX_KEY = "postCallsState";

const NOW_TICK = Duration.seconds(15);

type InviteToCallArgs = typeof InviteToCallArgsSchema.Encoded;

export type MoveCallArgs = Omit<typeof RescheduleCallArgsSchema.Encoded, "eventId">;

const inviteRequestKey = ({ callId, members, emails }: InviteToCallArgs) =>
  [
    callId,
    ...members.map(({ participantId }) => participantId),
    ...emails.map(({ inviteId }) => inviteId),
  ].join(":");

const BY_START = Order.mapInput(Order.number, (call: CallRecord) => call.scheduledFor ?? 0);

export interface PostCallsInputs {
  postId: string;
  teamId: string;
  teamSlug: string;
  onSchedule?: () => void;
  paused?: boolean;
}

export class PostCallsState {
  readonly #inputs: () => PostCallsInputs;
  readonly #flag;
  readonly #query;
  readonly #mirrorQuery;
  readonly #permissions;
  readonly #memberId: string;
  readonly #create;
  readonly #cancel;
  readonly #rename;
  readonly #reschedule;
  readonly #rsvp;
  readonly #invite;
  readonly #createdCallIds = new Set<string>();
  readonly #sentInvites = new Set<string>();
  #instantCallId = createId();
  #nowMs = $state(Date.now());

  constructor(inputs: () => PostCallsInputs) {
    this.#inputs = inputs;
    this.#flag = useFeatureFlag(
      () => "calls",
      () => ({ inDevValue: true, fallbackValue: false }),
    );
    this.#query = useZeroQuery(() => {
      const { postId, teamId, paused } = this.#inputs();

      return this.#flag.flagValue && !paused
        ? queries.calls.forPost({ postId, teamId })
        : undefined;
    });
    this.#mirrorQuery = useZeroQuery(() => {
      const { postId, teamId, paused } = this.#inputs();

      return this.#flag.flagValue && !paused
        ? queries.calls.mirrorsForPost({ postId, teamId })
        : undefined;
    });
    this.#permissions = useCirclePermissions(() => ({ slug: this.#inputs().teamSlug }));
    this.#memberId = useAuthContext().memberId;
    this.#create = useZeroMutation(() => ({
      mutator: mutators.calls.create,
      errorMessage: m.calls_start_failed(),
      onSuccess: ({ callId }) => {
        this.#createdCallIds.add(callId);
      },
    }));
    this.#cancel = useZeroMutation(() => ({
      mutator: mutators.calls.cancel,
      errorMessage: m.calls_cancel_failed(),
      key: ({ callId }) => callId,
    }));
    this.#rename = useZeroMutation(() => ({
      mutator: mutators.calls.rename,
      errorMessage: m.calls_rename_failed(),
    }));
    this.#reschedule = useZeroMutation(() => ({
      mutator: mutators.calls.reschedule,
      errorMessage: m.calls_move_failed(),
    }));
    this.#rsvp = useZeroMutation(() => ({
      mutator: mutators.calls.rsvp,
      errorMessage: m.calls_rsvp_failed(),
    }));
    this.#invite = useZeroMutation(() => ({
      mutator: mutators.calls.invite,
      settlement: "authoritative",
      errorMessage: m.calls_invite_failed(),
      key: ({ callId }) => callId,
      onSuccess: (args) => {
        this.#sentInvites.add(inviteRequestKey(args));
        toast.success(m.calls_invite_sent());
      },
    }));

    useInterval(() => ({
      time: NOW_TICK,
      autoStart: true,
      execute: () => {
        this.#nowMs = Date.now();
      },
    }));
  }

  readonly #calls = $derived.by((): readonly CallRecord[] => this.#query.current ?? []);

  readonly #liveCall = $derived(this.#calls.find(({ status }) => status === "live"));

  readonly #mirrors = $derived.by((): readonly CallMirror[] => this.#mirrorQuery.current ?? []);

  readonly #liveMirror = $derived(this.#mirrors.find(({ status }) => status === "live"));

  readonly #pendingInstant = $derived(
    this.#calls.find(({ status, scheduledFor }) => status === "scheduled" && scheduledFor === null),
  );

  readonly #nextScheduled = $derived(
    pipe(
      this.#calls,
      Array.filter(({ status, scheduledFor }) => status === "scheduled" && scheduledFor !== null),
      Array.sort(BY_START),
      Array.head,
      Option.getOrUndefined,
    ),
  );

  readonly #joinableScheduled = $derived(
    this.#nextScheduled !== undefined &&
      isInJoinWindow(this.#nextScheduled.scheduledFor, this.#nowMs)
      ? this.#nextScheduled
      : undefined,
  );

  get enabled() {
    return this.#flag.flagValue === true;
  }

  get ready() {
    return this.#query.complete && this.#mirrorQuery.complete;
  }

  get failed() {
    return this.#query.error !== undefined;
  }

  get calls() {
    return this.#calls;
  }

  get nowMs() {
    return this.#nowMs;
  }

  get liveCall() {
    return this.#liveCall;
  }

  get mirrors() {
    return this.#mirrors;
  }

  get liveMirror() {
    return this.#liveMirror;
  }

  get nextScheduled() {
    return this.#nextScheduled;
  }

  get joinableScheduled() {
    return this.#joinableScheduled;
  }

  get primary() {
    return this.#liveCall ?? this.#joinableScheduled ?? this.#nextScheduled ?? null;
  }

  get presentCount() {
    return this.#liveCall?.presentCount ?? 0;
  }

  get teamSlug() {
    return this.#inputs().teamSlug;
  }

  get openSchedule() {
    return this.#inputs().onSchedule;
  }

  get memberId() {
    return this.#memberId;
  }

  isCancelling = (callId: string) => this.#cancel.isPendingFor(callId);

  canCancel = (call: CallRecord) => call.status === "scheduled" && this.#manages(call);

  canEnd = (call: CallRecord) => call.status === "live" && this.#manages(call);

  canInvite = (call: CallRecord) => call.status === "scheduled" || call.status === "live";

  isInviting = (callId: string) => this.#invite.isPendingFor(callId);

  canRename = (call: CallRecord) => call.status !== "cancelled" && this.#manages(call);

  canMove = (call: CallRecord) =>
    call.status === "scheduled" &&
    call.scheduledFor !== null &&
    call.startedAt === null &&
    this.#manages(call);

  #manages = (call: CallRecord) =>
    call.createdById === this.#memberId || this.#permissions.hasRole(["owner", "admin"]);

  startInstant = async () => {
    const ongoing = this.#liveCall ?? this.#liveMirror ?? this.#pendingInstant;

    if (ongoing !== undefined) return ongoing.id;
    if (this.#calls.some(({ id }) => id === this.#instantCallId)) this.#instantCallId = createId();

    const callId = this.#instantCallId;
    const { postId, teamId } = this.#inputs();

    await this.#create.mutate({
      callId,
      postId,
      teamId,
      mode: "instant",
      scheduledFor: null,
      invitees: [],
      inviteEmails: [],
    });

    return this.#createdCallIds.has(callId) ? callId : undefined;
  };

  cancel = (callId: string) => {
    void this.#cancel.mutate({ callId });
  };

  rename = (callId: string, title: string) => {
    void this.#rename.mutate({ callId, title });
  };

  move = (args: MoveCallArgs) => {
    void this.#reschedule.mutate({ ...args, eventId: createUlid(Date.now()) });
  };

  invite = async (args: InviteToCallArgs) => {
    const requestKey = inviteRequestKey(args);

    await this.#invite.mutate(args);

    return this.#sentInvites.delete(requestKey);
  };

  rsvp = (callId: string, response: CallRsvpResponse) => {
    void this.#rsvp.mutate({ callId, response });
  };

  copyLink = async (call: CallRecord, source: CallLinkSource) => {
    try {
      await copyTextToClipboard(guestCallUrl(window.location.origin, call.shareToken));
      toast.success(m.common_status_link_copied());
      analytics.capture("call_link_copied", {
        call_id: call.id,
        post_id: call.postId ?? this.#inputs().postId,
        source,
      });
    } catch {
      toast.error(m.calls_copy_link_failed());
    }
  };
}

export const providePostCallsState = (inputs: () => PostCallsInputs) =>
  setContext(POST_CALLS_STATE_CTX_KEY, new PostCallsState(inputs));

export const usePostCallsState = () =>
  getContext<PostCallsState | undefined>(POST_CALLS_STATE_CTX_KEY);

export const usePostCallsStateFor = (inputs: () => PostCallsInputs) =>
  usePostCallsState() ?? providePostCallsState(inputs);
