import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { watch } from "runed";
import { plainPostTitle } from "$lib/components/calls/callRecord";
import { useZero, useZeroQuery } from "$lib/components/zero";
import { useRecapCitations } from "./recapCitations.svelte";
import { memberRecapCall } from "./recapModel";
import { quotableSpeakers } from "./recapQuote";
import { recapOffRecordGaps, recapTranscriptVersion } from "./recapRows";
import { recapSettled, recapVoiceNames } from "./recapVoices";
import { useRecapDelete } from "./useRecapDelete.svelte";
import { useRecapVoices } from "./useRecapVoices.svelte";
import { loadVoiceClip } from "./voiceClip";

interface MemberRecapDataInputs {
  readonly teamSlug: string;
  readonly postId: string;
  readonly callId: string;
}

const useMemberRecapSource = (inputs: () => MemberRecapDataInputs) => {
  const z = useZero();

  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId: inputs().postId }));
  const callQuery = useZeroQuery(() => queries.calls.byId({ callId: inputs().callId }));

  const post = $derived(postQuery.current ?? null);
  const record = $derived(callQuery.current?.postId === inputs().postId ? callQuery.current : null);
  const recapDelete = useRecapDelete(() => ({
    teamSlug: inputs().teamSlug,
    memberId: z.context?.memberId,
    call: record,
  }));
  const conversationTitle = $derived(post ? plainPostTitle(post.title, post.aiGeneratedTitle) : "");
  const recap = $derived(
    record && post
      ? memberRecapCall({
          call: record,
          conversationTitle,
          circle: { emoji: post.team?.emoji ?? "", name: post.team?.name ?? "" },
          memberId: z.context?.memberId,
          deletedBy: recapDelete.deletedBy,
        })
      : undefined,
  );
  const missing = $derived(
    (postQuery.complete && post === null) || (callQuery.complete && record === null),
  );

  return {
    get post() {
      return post;
    },
    get record() {
      return record;
    },
    get recap() {
      return recap;
    },
    get missing() {
      return missing;
    },
    get conversationTitle() {
      return conversationTitle;
    },
    recapDelete,
  };
};

export const useMemberRecapData = (inputs: () => MemberRecapDataInputs) => {
  const source = useMemberRecapSource(inputs);

  const loaded = $derived(source.recap !== undefined && source.record !== null);
  const ended = $derived(source.record?.status === "ended");
  const deleted = $derived(source.recap?.status === "deleted");
  const transcriptVersion = $derived(source.record ? recapTranscriptVersion(source.record) : 0);
  const citations = useRecapCitations(() => ({
    callId: inputs().callId,
    teamId: source.record?.teamId ?? null,
    call: source.record,
    transcriptVersion,
    summary: source.recap?.summary ?? null,
  }));
  const people = $derived(
    new Map(Array.map(source.recap?.people ?? [], (person) => [person.id, person] as const)),
  );
  const speakers = $derived(
    quotableSpeakers(source.recap?.people ?? [], source.record?.participants ?? []),
  );
  const viewerJoined = $derived((source.recap?.viewerParticipantIds.length ?? 0) > 0);
  const voiceNames = $derived(
    recapVoiceNames({
      participants: source.record?.participants ?? [],
      callId: inputs().callId,
      teamId: source.record?.teamId,
      teamSlug: inputs().teamSlug,
      viewerJoined,
    }),
  );
  const voices = useRecapVoices(() => ({
    callId: inputs().callId,
    teamId: source.record?.teamId ?? null,
    teamSlug: inputs().teamSlug,
    transcriptVersion,
    participants: source.record?.participants ?? [],
    eligible: ended && !deleted && viewerJoined,
    settled: source.record !== null && recapSettled(source.record.processingStatus),
    loaded,
    loadClip: loadVoiceClip,
  }));
  const gaps = $derived(source.record ? recapOffRecordGaps(source.record) : []);
  const counterpart = $derived(ended ? (source.recap?.summary?.counterpart?.name ?? null) : null);

  let opened = $state(false);
  const ready = $derived(opened || (loaded && voices.ready));

  watch(
    () => ready,
    (isReady) => {
      if (isReady) opened = true;
    },
  );

  return {
    get post() {
      return source.post;
    },
    get record() {
      return source.record;
    },
    get ended() {
      return ended;
    },
    get recap() {
      return source.recap;
    },
    get deleted() {
      return deleted;
    },
    get missing() {
      return source.missing;
    },
    get conversationTitle() {
      return source.conversationTitle;
    },
    get transcriptVersion() {
      return transcriptVersion;
    },
    get citeTimes() {
      return citations.times;
    },
    get probableRefs() {
      return citations.probableRefs;
    },
    get people() {
      return people;
    },
    get speakers() {
      return speakers;
    },
    get voiceNames() {
      return voiceNames;
    },
    get voices() {
      return voices.section;
    },
    get ready() {
      return ready;
    },
    get gaps() {
      return gaps;
    },
    get counterpart() {
      return counterpart;
    },
    recapDelete: source.recapDelete,
  };
};
