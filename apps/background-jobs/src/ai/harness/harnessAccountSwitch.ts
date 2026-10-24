import type { HarnessLimitScope } from "./harnessAccountSignalReading";
import type {
  HarnessAccountSwapState,
  HarnessAccountSwapTurn,
  HarnessAccountSwitchReason,
  HarnessModelAccount,
  HarnessSwitchNote,
} from "./types";
import {
  AnalyticsService,
  CredentialOwner,
  headroomScore,
  modelFamily,
  selectAccount,
  UserModelCredentialsProvider,
  usableAccounts,
} from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, HashSet, Option, pipe, Ref } from "effect";
import { accountSwitchNote } from "#ai/agentErrorCards";
import { AGENT_ERROR_PART_ID } from "#exports/ai/index";
import { harnessAccountLabel } from "./harnessAccountLabel";
import { rewriteChatgptAccount } from "./harnessCodexAccountHeader";

const ACCOUNT_SWITCH_PART_PREFIX = `${AGENT_ERROR_PART_ID}-account`;
const SWITCH_SIGNAL_SETTLE = Duration.seconds(30);

interface FailedRead {
  readonly _tag: string;
}

const unreadableAccounts =
  <A>(fallback: A) =>
  ({ _tag }: FailedRead) =>
    Effect.logWarning("Could not read the connected accounts for a switch", {
      errorTag: _tag,
    }).pipe(Effect.as(fallback));

const accountReadFailures = <A>(fallback: A) => ({
  UserModelCredentialsProviderError: unreadableAccounts(fallback),
  UserModelCredentialsAdapterError: unreadableAccounts(fallback),
  LocalModelCredentialsStaleError: unreadableAccounts(fallback),
  LocalModelCredentialsUnreadableError: unreadableAccounts(fallback),
});

export const listHarnessAccounts = Effect.fn("harness.listAccounts")(function* (
  turn: HarnessAccountSwapTurn,
) {
  const umc = yield* UserModelCredentialsProvider;

  return yield* umc
    .listAccounts({
      owner: CredentialOwner.User({ userId: turn.user.userId }),
      credentialsType: turn.provider,
    })
    .pipe(Effect.catchTags(accountReadFailures<readonly HarnessModelAccount[]>([])));
});

export interface HarnessSwapStep {
  readonly turn: HarnessAccountSwapTurn;
  readonly state: HarnessAccountSwapState;
}

const swapExclusions = ({ turn, state }: HarnessSwapStep) =>
  Effect.zipWith(Ref.get(state.tried), turn.credential.currentAccount, (tried, current) =>
    HashSet.add(tried, current),
  );

interface NextAccountOptions extends HarnessSwapStep {
  readonly rebind: boolean;
}

const nextHarnessAccount = Effect.fn("harness.nextAccount")(function* ({
  turn,
  state,
  rebind,
}: NextAccountOptions) {
  const exclude = yield* swapExclusions({ turn, state });

  return yield* selectAccount({
    owner: CredentialOwner.User({ userId: turn.user.userId }),
    provider: turn.provider,
    modelId: Option.some(turn.modelId),
    affinityKey: Option.some(turn.conversationId).pipe(Option.filter(() => rebind)),
    exclude,
    usableOnly: true,
  }).pipe(Effect.catchTags(accountReadFailures(Option.none<HarnessModelAccount>())));
});

const storedResets = (account: Option.Option<HarnessModelAccount>) =>
  pipe(
    Option.toArray(account),
    Array.flatMap(({ session, weekly, scoped }) => [
      ...Array.getSomes([session, weekly]),
      ...scoped,
    ]),
    Array.filterMap(({ resetsAt }) => resetsAt),
    Array.map((resetsAt) => Math.floor(resetsAt.getTime() / 1000)),
    HashSet.fromIterable,
  );

export const announceSwitch = (turn: HarnessAccountSwapTurn, note: HarnessSwitchNote) =>
  Effect.sync(() => turn.writer.write({ type: "data-agentError", ...note }));

export interface HarnessSwitchPlan {
  readonly reason: HarnessAccountSwitchReason;
  readonly scope: HarnessLimitScope;
}

interface SwitchHarnessAccountOptions extends HarnessSwapStep, HarnessSwitchPlan {
  readonly target: HarnessModelAccount;
}

const switchHarnessAccount = Effect.fn("harness.switchAccount")(function* ({
  turn,
  state,
  target,
  reason,
  scope,
}: SwitchHarnessAccountOptions) {
  const analytics = yield* AnalyticsService;

  const from = yield* turn.credential.currentAccount;
  const accounts = yield* listHarnessAccounts(turn);
  const exclude = yield* swapExclusions({ turn, state });
  const available = usableAccounts({
    accounts,
    now: new Date(yield* Clock.currentTimeMillis),
    exclude,
    supportsModel: () => true,
    family: modelFamily(turn.provider, turn.modelId),
  }).length;

  yield* turn.credential.switchAccount(target.id, (switched) =>
    Effect.transposeMapOption(
      Option.filter(switched.accountId, () => turn.kind === "codex"),
      (accountId) =>
        rewriteChatgptAccount({
          harnessSandbox: turn.harnessSandbox,
          accessToken: switched.accessToken,
          accountId,
        }),
    ).pipe(Effect.asVoid),
  );

  const attempt = yield* Ref.updateAndGet(state.switches, (count) => count + 1);
  const account = yield* harnessAccountLabel({
    userId: turn.user.userId,
    provider: turn.provider,
    accountRowId: target.id,
  });
  const previousResets = yield* Ref.getAndSet(state.accountResets, HashSet.empty<number>());

  yield* Ref.update(state.tried, HashSet.add(target.id));
  yield* Ref.set(
    state.settling,
    Option.some({
      until: (yield* Clock.currentTimeMillis) + Duration.toMillis(SWITCH_SIGNAL_SETTLE),
      resets: HashSet.union(
        previousResets,
        storedResets(Array.findFirst(accounts, ({ id }) => id === from)),
      ),
    }),
  );
  yield* analytics.forSubject(turn.user).capture("agent_account_switched", {
    conversation_id: turn.conversationId,
    agent_kind: turn.kind,
    reason,
    scope: scope === "account" ? "account" : "model",
    attempt,
    accounts_available: available,
    from_account_id: from,
    to_account_id: target.id,
    $insert_id: `agent-account-switched-${turn.streamId}-${attempt}`,
  });
  yield* Effect.logInfo("Switched the agent to another connected account", {
    conversationId: turn.conversationId,
    fromAccountId: from,
    toAccountId: target.id,
    reason,
    attempt,
  });

  return {
    id: `${ACCOUNT_SWITCH_PART_PREFIX}-${attempt}`,
    data: accountSwitchNote({ provider: turn.provider, account }),
  } satisfies HarnessSwitchNote;
});

export interface SwitchToNextAccountOptions extends HarnessSwapStep, HarnessSwitchPlan {}

export const switchToNextAccount = Effect.fn("harness.switchToNextAccount")(function* (
  options: SwitchToNextAccountOptions,
) {
  const accounts = yield* listHarnessAccounts(options.turn);

  const attempt = Effect.gen(function* () {
    if ((yield* Ref.get(options.state.switches)) >= accounts.length) {
      return Option.none<HarnessSwitchNote>();
    }

    const next = yield* nextHarnessAccount({ ...options, rebind: true });

    return yield* Effect.transposeMapOption(next, (target) =>
      switchHarnessAccount({ ...options, target }).pipe(
        Effect.tapError((error) =>
          Effect.logWarning("Could not switch the agent to a connected account", {
            conversationId: options.turn.conversationId,
            accountId: target.id,
            errorTag: error._tag,
          }).pipe(Effect.zipRight(Ref.update(options.state.tried, HashSet.add(target.id)))),
        ),
      ),
    );
  });

  return yield* attempt.pipe(
    Effect.retry({ times: accounts.length }),
    Effect.catchTags({
      HarnessCredentialsStaleError: () => Effect.succeed(Option.none<HarnessSwitchNote>()),
      HarnessCredentialsMissingError: () => Effect.succeed(Option.none<HarnessSwitchNote>()),
      HarnessCredentialBrokerError: () => Effect.succeed(Option.none<HarnessSwitchNote>()),
    }),
  );
});

export const switchEarly = Effect.fn("harness.switchEarly")(function* ({
  turn,
  state,
}: HarnessSwapStep) {
  const current = yield* turn.credential.currentAccount;
  const accounts = yield* listHarnessAccounts(turn);
  const candidate = yield* nextHarnessAccount({ turn, state, rebind: false });
  const now = new Date(yield* Clock.currentTimeMillis);

  const family = modelFamily(turn.provider, turn.modelId);
  const score = (account: HarnessModelAccount) => headroomScore({ account, now, family });
  const roomier = Option.filter(candidate, (target) =>
    Array.findFirst(accounts, ({ id }) => id === current).pipe(
      Option.exists((bound) => score(target) < score(bound)),
    ),
  );

  yield* Effect.transposeMapOption(roomier, (target) =>
    switchHarnessAccount({ turn, state, target, reason: "warning", scope: "account" }).pipe(
      Effect.flatMap((note) => announceSwitch(turn, note)),
    ),
  );
});
