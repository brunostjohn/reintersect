import type { MutatorResult } from "@reintersect/database/zero";
import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useEffect, useState } from "react";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { memberDisplayName } from "@/lib/people";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";
import { PollCard } from "./PollCard";

const MAX_TIMEOUT_MS = 2_147_483_647;

const notifyFailure = () => showToast({ kind: "error", title: m.editor_poll_failed() });

const commit = (result: MutatorResult) => {
  runMutation(result, { silent: true });
  void Promise.all([result.client, result.server]).then((outcomes) => {
    if (outcomes.some((outcome) => outcome.type === "error")) notifyFailure();
  }, notifyFailure);
};

interface NextSelectionOptions {
  selected: ReadonlyArray<string>;
  optionId: string;
  allowMultiple: boolean;
}

const nextSelection = ({ selected, optionId, allowMultiple }: NextSelectionOptions) => {
  if (selected.includes(optionId)) return selected.filter((id) => id !== optionId);
  return allowMultiple ? [...selected, optionId] : [optionId];
};

interface LoadState {
  type: "unknown" | "complete" | "error";
  found: boolean;
}

const loadError = ({ type, found }: LoadState) => {
  if (type === "error") return m.editor_poll_load_failed();
  if (type === "complete" && !found) return m.editor_poll_unavailable();
  return undefined;
};

export interface LivePollProps {
  attrs: PollAttrs;
}

const PublishedPoll = ({ attrs }: LivePollProps) => {
  const z = useZero();
  const myMemberId = useMyMemberId();
  const [poll, details] = useQuery(queries.polls.byId({ pollId: attrs.id }));
  const [now, setNow] = useState(Date.now);
  const closesAt = poll ? poll.closesAt : attrs.closesAt;

  useEffect(() => {
    if (closesAt === null || closesAt <= now) return;
    const timeout = setTimeout(
      () => setNow(Date.now()),
      Math.min(closesAt - now + 1, MAX_TIMEOUT_MS),
    );
    return () => clearTimeout(timeout);
  }, [closesAt, now]);

  const votes = poll?.votes ?? [];
  const allowMultiple = poll?.allowMultiple ?? attrs.allowMultiple;
  const closed =
    poll !== undefined &&
    (poll.closedAt !== null || (poll.closesAt !== null && poll.closesAt <= now));
  const selected = votes
    .filter((vote) => vote.memberId === myMemberId)
    .map((vote) => vote.optionId);
  const options = (poll?.options ?? attrs.options).map((option) => ({
    id: option.id,
    label: option.label,
    selected: selected.includes(option.id),
    voters: votes
      .filter((vote) => vote.optionId === option.id)
      .map((vote) =>
        vote.member?.user ? memberDisplayName(vote.member.user) : m.editor_poll_unnamed_member(),
      ),
  }));

  const toggle = (optionId: string) => {
    haptics.select();
    commit(
      z.mutate(
        mutators.poll.setResponse({
          pollId: attrs.id,
          optionIds: nextSelection({ selected, optionId, allowMultiple }),
        }),
      ),
    );
  };

  const reopenDeadline = poll?.closesAt && poll.closesAt > now ? poll.closesAt : null;
  const manage: NativeDropdownItem = closed
    ? {
        label: m.editor_poll_reopen(),
        icon: "lock-open",
        onPress: () =>
          commit(z.mutate(mutators.poll.reopen({ pollId: attrs.id, closesAt: reopenDeadline }))),
      }
    : {
        label: m.editor_poll_close(),
        icon: "lock",
        onPress: () => commit(z.mutate(mutators.poll.close({ pollId: attrs.id }))),
      };

  return (
    <PollCard
      question={poll?.question ?? attrs.question}
      allowMultiple={allowMultiple}
      closesAt={closesAt}
      closed={closed}
      options={options}
      respondents={new Set(votes.map((vote) => vote.memberId)).size}
      interactive={poll !== undefined}
      error={loadError({ type: details.type, found: poll !== undefined })}
      actions={poll && poll.createdByMemberId === myMemberId ? [manage] : undefined}
      onToggle={toggle}
    />
  );
};

export const LivePoll = ({ attrs }: LivePollProps) => {
  if (attrs.published) return <PublishedPoll attrs={attrs} />;

  return (
    <PollCard
      question={attrs.question}
      allowMultiple={attrs.allowMultiple}
      closesAt={attrs.closesAt}
      closed={false}
      options={attrs.options.map((option) => ({ ...option, selected: false, voters: [] }))}
      respondents={0}
      interactive={false}
    />
  );
};
