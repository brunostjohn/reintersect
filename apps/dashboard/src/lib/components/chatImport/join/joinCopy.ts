import type {
  DiscordJoinInfo,
  DiscordJoinMatchFailure,
  DiscordJoinSignInProblem,
  DiscordJoinView,
  DiscordJoinWaiting,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Match, Option } from "effect";

type DiscordJoinClaimView = Extract<DiscordJoinView, { readonly kind: "match" | "memberMatch" }>;

type DiscordJoinSignInView = Extract<
  DiscordJoinView,
  { readonly kind: "signIn" | "memberNoDiscord" }
>;

export const joinHeading = ({ admin, server }: DiscordJoinInfo) =>
  server.name.length > 0
    ? m.chat_import_join_heading({ admin: admin.name, server: server.name })
    : m.chat_import_join_heading_unnamed_server({ admin: admin.name });

export const waitingHeadline = (invite: DiscordJoinInfo, match: DiscordJoinWaiting) =>
  Match.value({ messages: match.messageCount, circles: match.circles.length }).pipe(
    Match.when({ messages: (count) => count > 0, circles: (count) => count > 0 }, (counts) =>
      m.chat_import_join_waiting_messages_and_circles(counts),
    ),
    Match.when({ messages: (count) => count > 0 }, ({ messages }) =>
      m.chat_import_join_waiting_messages({ count: messages }),
    ),
    Match.when({ circles: (count) => count > 0 }, ({ circles }) =>
      m.chat_import_join_waiting_circles({ count: circles }),
    ),
    Match.orElse(() => m.chat_import_join_waiting_workspace({ workspace: invite.workspace.name })),
  );

export const signInProblemLine = (problem: DiscordJoinSignInProblem, { admin }: DiscordJoinInfo) =>
  Match.value(problem).pipe(
    Match.when("waitlistRequired", () =>
      m.chat_import_join_problem_waitlist({ admin: admin.name }),
    ),
    Match.when("unverifiedEmail", () => m.chat_import_join_problem_unverified_email()),
    Match.when("linkUnverified", () => m.chat_import_join_problem_link_unverified()),
    Match.when("accountNotLinked", () => m.chat_import_join_problem_account_not_linked()),
    Match.when("emailMismatch", () => m.chat_import_join_problem_email_mismatch()),
    Match.when("discordTaken", () => m.chat_import_join_problem_discord_taken()),
    Match.when("signInFailed", () => m.chat_import_join_problem_sign_in_failed()),
    Match.when("startFailed", () => m.chat_import_join_problem_start_failed()),
    Match.exhaustive,
  );

export const matchFailureLine = (
  failure: DiscordJoinMatchFailure,
  { admin, workspace }: DiscordJoinInfo,
) =>
  Match.value(failure).pipe(
    Match.when("unpaid", () =>
      m.chat_import_join_claim_unpaid({ workspace: workspace.name, admin: admin.name }),
    ),
    Match.when("failed", () => m.chat_import_join_claim_failed({ workspace: workspace.name })),
    Match.exhaustive,
  );

const memberClaimFailureLine = (failure: DiscordJoinMatchFailure, invite: DiscordJoinInfo) =>
  failure === "unpaid"
    ? matchFailureLine(failure, invite)
    : m.chat_import_join_member_claim_failed();

const claimAction = ({ kind, invite, failure }: DiscordJoinClaimView) => {
  if (Option.contains(failure, "unpaid")) return Option.none();
  if (kind === "memberMatch") {
    return Option.some({
      label: m.chat_import_join_bring_messages(),
      busyLabel: m.chat_import_join_bringing_messages(),
    });
  }

  return Option.some({
    label: m.chat_import_join_join({ workspace: invite.workspace.name }),
    busyLabel: m.chat_import_join_joining({ workspace: invite.workspace.name }),
  });
};

export const matchCopy = (view: DiscordJoinClaimView) => {
  const { invite, match, failure } = view;

  if (view.kind === "memberMatch") {
    return {
      headline: m.chat_import_join_waiting_messages({ count: match.messageCount }),
      circles: [],
      action: claimAction(view),
      failure: Option.map(failure, (current) => memberClaimFailureLine(current, invite)),
    };
  }

  return {
    headline: waitingHeadline(invite, match),
    circles: match.circles,
    action: claimAction(view),
    failure: Option.map(failure, (current) => matchFailureLine(current, invite)),
  };
};

const signInDescription = (view: DiscordJoinSignInView) => {
  const workspace = view.invite.workspace.name;

  if (view.kind === "memberNoDiscord") {
    return view.remedy === "differentAccount"
      ? m.chat_import_join_member_description_different_account()
      : m.chat_import_join_member_description();
  }
  if (view.remedy === "emailCode") return m.chat_import_join_description_email_code({ workspace });
  if (view.remedy === "differentAccount") {
    return m.chat_import_join_description_different_account({ workspace });
  }
  if (Option.contains(view.problem, "waitlistRequired")) {
    return m.chat_import_join_description_waitlist({ admin: view.invite.admin.name, workspace });
  }

  return m.chat_import_join_description({ workspace });
};

export const signInCopy = (view: DiscordJoinSignInView) =>
  view.kind === "memberNoDiscord"
    ? {
        heading: m.chat_import_join_member_heading({ workspace: view.invite.workspace.name }),
        description: signInDescription(view),
        discordLabel: m.chat_import_join_link_discord(),
      }
    : {
        heading: joinHeading(view.invite),
        description: signInDescription(view),
        discordLabel: m.chat_import_join_continue(),
      };
