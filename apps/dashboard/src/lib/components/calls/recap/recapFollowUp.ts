import type { RecapCall } from "@reintersect/recap-svelte";
import { callDebriefRef, callSummaryHandleSide, callSummaryOwnerName } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { recapPeopleByHandle } from "@reintersect/recap-svelte/model";
import { formatRecapDue } from "@reintersect/recap-svelte/time";
import { Array, Option, pipe } from "effect";
import { recapMarkdown } from "./recapMarkdown";

export interface FollowUpGuest {
  readonly name: string | null;
  readonly email: string | null;
}

interface FollowUpParticipant {
  readonly kind: string;
  readonly guestName: string | null;
  readonly guestEmail: string | null;
  readonly inviteId: string | null;
  readonly firstJoinedAt: number | null;
}

interface FollowUpInvite {
  readonly id: string;
  readonly email: string;
  readonly cancelledAt: number | null;
}

interface FollowUpGuestsOptions {
  readonly participants: readonly FollowUpParticipant[];
  readonly invites: readonly FollowUpInvite[];
}

const guestKey = ({ name, email }: FollowUpGuest) =>
  email === null ? `name:${name ?? ""}` : `email:${email.toLowerCase()}`;

export const followUpGuests = ({ participants, invites }: FollowUpGuestsOptions) => {
  const guests = Array.filter(participants, ({ kind }) => kind === "guest");
  const live = Array.filter(invites, ({ cancelledAt }) => cancelledAt === null);
  const invited = Array.map(
    live,
    ({ id, email }): FollowUpGuest => ({
      name: Array.findFirst(guests, ({ inviteId }) => inviteId === id).pipe(
        Option.flatMap(({ guestName }) => Option.fromNullable(guestName)),
        Option.getOrNull,
      ),
      email,
    }),
  );
  const joined = Array.filterMap(guests, ({ guestName, guestEmail, inviteId, firstJoinedAt }) =>
    firstJoinedAt === null || Array.some(live, ({ id }) => id === inviteId)
      ? Option.none()
      : Option.some<FollowUpGuest>({ name: guestName, email: guestEmail }),
  );

  return pipe(
    [...joined, ...invited],
    Array.filter(({ name, email }) => name !== null || email !== null),
    Array.dedupeWith((a, b) => guestKey(a) === guestKey(b)),
  );
};

const guestLine = ({ name, email }: FollowUpGuest) => {
  if (name === null) return `- ${email}`;
  if (email === null) return `- ${name}`;

  return `- ${name} <${email}>`;
};

const promiseLines = (call: RecapCall) => {
  const people = recapPeopleByHandle(call.people);
  const probableRefs = new Set(call.probableRefs ?? []);
  const ownerName = (owner: string, index: number) =>
    Option.map(Option.fromNullable(people.get(owner)?.name), (name) =>
      probableRefs.has(callDebriefRef({ _tag: "nextStep", index }))
        ? m.calls_recap_voice_probably({ name })
        : name,
    );

  return Array.filterMap(call.summary?.nextSteps ?? [], ({ text, owner, due }, index) => {
    if (callSummaryHandleSide(owner) !== "us") return Option.none();

    const details = Array.filterMap(
      [
        Option.getOrNull(
          callSummaryOwnerName({
            owner,
            nameOf: (handle) => ownerName(handle, index),
            reintersect: m.common_labels_reintersect(),
          }),
        ),
        due === null ? null : m.calls_recap_markdown_due({ date: formatRecapDue(due, true) }),
      ],
      Option.fromNullable,
    );

    return Option.some(
      Array.isNonEmptyReadonlyArray(details) ? `- ${text} (${details.join(", ")})` : `- ${text}`,
    );
  });
};

const section = (title: string, lines: readonly string[]) =>
  lines.length === 0 ? [] : [[title, ...lines].join("\n")];

interface FollowUpMessageOptions {
  readonly call: RecapCall;
  readonly counterpart: string;
  readonly guests: readonly FollowUpGuest[];
}

export const followUpMessage = ({ call, counterpart, guests }: FollowUpMessageOptions) =>
  [
    m.calls_recap_followup_prompt_intro({ counterpart, title: call.title }),
    ...section(m.calls_recap_followup_prompt_recipients(), Array.map(guests, guestLine)),
    ...section(m.calls_recap_followup_prompt_promises(), promiseLines(call)),
    m.calls_recap_followup_prompt_instructions(),
    m.calls_recap_followup_prompt_gmail(),
    m.calls_recap_followup_prompt_recap(),
    recapMarkdown({ call, transcript: undefined }),
  ].join("\n\n");
