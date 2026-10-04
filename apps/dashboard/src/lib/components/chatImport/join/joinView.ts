import type {
  DiscordJoinClaimFailure,
  DiscordJoinInfo,
  DiscordJoinLoadFailure,
  DiscordJoinMatchFailure,
  DiscordJoinPreview,
  DiscordJoinQueryError,
  DiscordJoinSignInProblem,
  DiscordJoinStartFailure,
  DiscordJoinView,
  DiscordJoinViewInput,
} from "./types";
import { Array, Match, Option } from "effect";

const LOADING: DiscordJoinView = { kind: "loading" };

const ENTERING: DiscordJoinView = { kind: "entering" };

const EMAIL_CODE_PROBLEMS: ReadonlyArray<DiscordJoinSignInProblem> = [
  "accountNotLinked",
  "unverifiedEmail",
];

const DIFFERENT_ACCOUNT_PROBLEMS: ReadonlyArray<DiscordJoinSignInProblem> = [
  "emailMismatch",
  "discordTaken",
];

const failureTag = (error: DiscordJoinQueryError) =>
  error._tag === "EffectQueryFailure" ? Option.some(error.failure) : Option.none();

export const callbackProblemOf = (code: string | null) =>
  Option.fromNullable(code).pipe(
    Option.map((value) =>
      Match.value(value).pipe(
        Match.withReturnType<DiscordJoinSignInProblem>(),
        Match.when("waitlist_required", () => "waitlistRequired"),
        Match.when("unverified_discord_email", () => "unverifiedEmail"),
        Match.when("account_not_linked", () => "accountNotLinked"),
        Match.when("email_doesn't_match", () => "emailMismatch"),
        Match.when("account_already_linked_to_different_user", () => "discordTaken"),
        Match.when("unable_to_link_account", () => "unverifiedEmail"),
        Match.orElse(() => "signInFailed"),
      ),
    ),
  );

export const loadFailureOf = (error: DiscordJoinQueryError) =>
  failureTag(error).pipe(
    Option.filter(({ _tag }) => _tag === "DiscordJoinNotFoundError"),
    Option.match({
      onNone: (): DiscordJoinLoadFailure => "failed",
      onSome: (): DiscordJoinLoadFailure => "notFound",
    }),
  );

export const startFailureOf = (error: DiscordJoinQueryError) =>
  Option.match(failureTag(error), {
    onNone: () => "failed" as const,
    onSome: (failure) =>
      Match.value(failure._tag).pipe(
        Match.withReturnType<DiscordJoinStartFailure>(),
        Match.when("DiscordJoinNotFoundError", () => "notFound"),
        Match.when("DiscordJoinLinkOffError", () => "linkOff"),
        Match.orElse(() => "failed"),
      ),
  });

export const claimFailureOf = (error: DiscordJoinQueryError) =>
  Option.match(failureTag(error), {
    onNone: (): DiscordJoinClaimFailure => ({ kind: "failed" }),
    onSome: (failure) =>
      Match.value(failure).pipe(
        Match.withReturnType<DiscordJoinClaimFailure>(),
        Match.tag("DiscordJoinNotOnListError", ({ adminName }) => ({
          kind: "notOnList",
          adminName,
        })),
        Match.tag("DiscordJoinLinkOffError", () => ({ kind: "linkOff" })),
        Match.tag("DiscordJoinNoDiscordAccountError", () => ({ kind: "noDiscordAccount" })),
        Match.tag("DiscordJoinNotFoundError", () => ({ kind: "notFound" })),
        Match.tag("UnpaidError", () => ({ kind: "unpaid" })),
        Match.orElse(() => ({ kind: "failed" })),
      ),
  });

const problemOf = ({ callbackProblem, start, session }: DiscordJoinViewInput) =>
  Option.filter(start.failure, (failure) => failure === "failed").pipe(
    Option.as<DiscordJoinSignInProblem>("startFailed"),
    Option.orElse(() => callbackProblem),
    Option.map((problem) =>
      session === "signedIn" && problem === "unverifiedEmail" ? "linkUnverified" : problem,
    ),
  );

const remedyOf = (problem: Option.Option<DiscordJoinSignInProblem>, signedIn: boolean) => {
  const matches = (problems: ReadonlyArray<DiscordJoinSignInProblem>) =>
    Option.exists(problem, (current) => Array.contains(problems, current));

  if (!signedIn && matches(EMAIL_CODE_PROBLEMS)) return "emailCode";
  if (signedIn && matches(DIFFERENT_ACCOUNT_PROBLEMS)) return "differentAccount";

  return "discord";
};

const signInView = (invite: DiscordJoinInfo, input: DiscordJoinViewInput): DiscordJoinView => {
  const problem = problemOf(input);
  const signedIn = input.session === "signedIn";

  return {
    kind: "signIn",
    invite,
    problem,
    remedy: remedyOf(problem, signedIn),
    starting: input.start.pending,
    signedIn,
  };
};

const startDeadEnd = (invite: DiscordJoinInfo, failure: DiscordJoinStartFailure) =>
  Match.value(failure).pipe(
    Match.withReturnType<Option.Option<DiscordJoinView>>(),
    Match.when("notFound", () => Option.some<DiscordJoinView>({ kind: "notFound" })),
    Match.when("linkOff", () => Option.some<DiscordJoinView>({ kind: "linkOff", invite })),
    Match.orElse(() => Option.none()),
  );

const claimOutcome = (
  invite: DiscordJoinInfo,
  failure: DiscordJoinClaimFailure,
  input: DiscordJoinViewInput,
) =>
  Match.value(failure).pipe(
    Match.withReturnType<Option.Option<DiscordJoinView>>(),
    Match.when({ kind: "notOnList" }, ({ adminName }) =>
      Option.some<DiscordJoinView>({ kind: "notOnList", invite, adminName }),
    ),
    Match.when({ kind: "linkOff" }, () =>
      Option.some<DiscordJoinView>({ kind: "linkOff", invite }),
    ),
    Match.when({ kind: "notFound" }, () => Option.some<DiscordJoinView>({ kind: "notFound" })),
    Match.when({ kind: "noDiscordAccount" }, () =>
      Option.some<DiscordJoinView>(signInView(invite, input)),
    ),
    Match.orElse(() => Option.none()),
  );

const matchFailure = (failure: Option.Option<DiscordJoinClaimFailure>) =>
  Option.flatMap(failure, ({ kind }) =>
    kind === "unpaid" || kind === "failed"
      ? Option.some<DiscordJoinMatchFailure>(kind)
      : Option.none(),
  );

const claimFields = ({ claim }: DiscordJoinViewInput) => ({
  claiming: claim.pending,
  failure: matchFailure(claim.failure),
});

const previewView = (
  invite: DiscordJoinInfo,
  preview: DiscordJoinPreview,
  input: DiscordJoinViewInput,
) =>
  Match.value(preview).pipe(
    Match.withReturnType<DiscordJoinView>(),
    Match.tag("noDiscordAccount", () => signInView(invite, input)),
    Match.tag("notOnList", ({ adminName }) => ({ kind: "notOnList", invite, adminName })),
    Match.tag("alreadyMember", () => ENTERING),
    Match.tag("memberNoDiscord", ({ organizationId }) => {
      const problem = problemOf(input);

      return {
        kind: "memberNoDiscord",
        invite,
        organizationId,
        problem,
        remedy: remedyOf(problem, true),
        linking: input.start.pending,
      };
    }),
    Match.tag("linkOff", () => ({ kind: "linkOff", invite })),
    Match.tag("match", (match) => ({ kind: "match", invite, match, ...claimFields(input) })),
    Match.tag("memberMatch", (match) =>
      match.messageCount > 0
        ? {
            kind: "memberMatch",
            invite,
            match,
            organizationId: match.organizationId,
            ...claimFields(input),
          }
        : {
            kind: "memberNothingWaiting",
            invite,
            match,
            organizationId: match.organizationId,
            opening: input.claim.pending,
          },
    ),
    Match.exhaustive,
  );

const signedInView = (invite: DiscordJoinInfo, input: DiscordJoinViewInput): DiscordJoinView => {
  if (input.claim.succeeded || input.entering) return ENTERING;

  const claimed = Option.flatMap(input.claim.failure, (failure) =>
    claimOutcome(invite, failure, input),
  );
  if (Option.isSome(claimed)) return claimed.value;

  const { preview } = input;
  if (preview.status === "pending") return LOADING;
  if (preview.status === "failed") {
    return preview.failure === "notFound" ? { kind: "notFound" } : { kind: "loadFailed" };
  }

  return previewView(invite, preview.value, input);
};

const inviteView = (invite: DiscordJoinInfo, input: DiscordJoinViewInput): DiscordJoinView => {
  if (!invite.active) return { kind: "linkOff", invite };

  const deadEnd = Option.flatMap(input.start.failure, (failure) => startDeadEnd(invite, failure));
  if (Option.isSome(deadEnd)) return deadEnd.value;

  return Match.value(input.session).pipe(
    Match.withReturnType<DiscordJoinView>(),
    Match.when("pending", () => LOADING),
    Match.when("signedOut", () => signInView(invite, input)),
    Match.when("signedIn", () => signedInView(invite, input)),
    Match.exhaustive,
  );
};

export const discordJoinView = (input: DiscordJoinViewInput): DiscordJoinView => {
  const { info } = input;

  if (info.status === "pending") return LOADING;
  if (info.status === "failed") {
    return info.failure === "notFound" ? { kind: "notFound" } : { kind: "loadFailed" };
  }

  return inviteView(info.value, input);
};
