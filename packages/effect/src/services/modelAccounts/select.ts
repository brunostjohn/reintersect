import type { ModelProvider } from "@reintersect/database";
import type { CredentialOwner, ModelAccount } from "#types/modelAuth";
import { Array, Clock, Effect, HashSet, Option, pipe } from "effect";
import { readBinding, writeBinding } from "#services/modelAccounts/binding";
import { modelFamily } from "#services/modelAccounts/modelFamily";
import { earliestLimited, pickByHeadroom, usableAccounts } from "#services/modelAccounts/rank";
import { RedisClientService } from "#services/redis";
import { UserModelCredentialsProvider } from "#services/userModelCredentials/context";
import { cachedAccountModels } from "#services/userModelCredentials/modelList";

export interface SelectAccountOptions {
  readonly owner: CredentialOwner;
  readonly provider: ModelProvider;
  readonly modelId: Option.Option<string>;
  readonly affinityKey: Option.Option<string>;
  readonly exclude: HashSet.HashSet<string>;
  readonly usableOnly?: boolean;
}

type SelectionReason = "bound" | "headroom" | "earliest-limited";

interface UnsupportedAccountsOptions {
  readonly provider: ModelProvider;
  readonly accounts: readonly ModelAccount[];
  readonly modelId: Option.Option<string>;
}

const unsupportedAccountIds = Effect.fn("ModelAccounts.unsupportedAccountIds")(function* ({
  provider,
  accounts,
  modelId,
}: UnsupportedAccountsOptions) {
  const redis = yield* Effect.serviceOption(RedisClientService);

  const lookup = Option.all({ client: redis, target: modelId });

  if (Option.isNone(lookup)) return HashSet.empty<string>();

  const { client, target } = lookup.value;
  const unsupported = yield* Effect.filter(
    accounts,
    (account) =>
      cachedAccountModels({ provider, accountId: account.id }).pipe(
        Effect.map((cached) =>
          Option.exists(cached, (models) => !Array.some(models, ({ id }) => id === target)),
        ),
      ),
    { concurrency: "unbounded" },
  ).pipe(Effect.provideService(RedisClientService, client));

  return HashSet.fromIterable(Array.map(unsupported, ({ id }) => id));
});

const keepsBinding = (bound: ModelAccount, usable: readonly ModelAccount[]) =>
  !bound.usingExtraUsage || Array.every(usable, ({ usingExtraUsage }) => usingExtraUsage);

const selection = (reason: SelectionReason) => (account: ModelAccount) => ({ reason, account });

export const selectAccount = Effect.fn("ModelAccounts.selectAccount")(function* ({
  owner,
  provider,
  modelId,
  affinityKey,
  exclude,
  usableOnly = false,
}: SelectAccountOptions) {
  const umc = yield* UserModelCredentialsProvider;

  const accounts = yield* umc.listAccounts({ owner, credentialsType: provider });
  const unsupported = yield* unsupportedAccountIds({ provider, accounts, modelId });
  const now = new Date(yield* Clock.currentTimeMillis);
  const supportsModel = (accountId: string) => !HashSet.has(unsupported, accountId);
  const family = Option.flatMap(modelId, (id) => modelFamily(provider, id));
  const usable = usableAccounts({ accounts, now, exclude, supportsModel, family });

  const bound = yield* Option.match(affinityKey, {
    onNone: () => Effect.succeedNone,
    onSome: (key) => readBinding({ owner, provider, affinityKey: key }),
  });

  const chosen = pipe(
    Option.flatMap(bound, (boundId) => Array.findFirst(usable, ({ id }) => id === boundId)),
    Option.filter((account) => keepsBinding(account, usable)),
    Option.map(selection("bound")),
    Option.orElse(() =>
      Option.map(pickByHeadroom({ accounts: usable, now, family }), selection("headroom")),
    ),
    Option.orElse(() =>
      Option.map(
        earliestLimited({
          accounts: Array.filter(accounts, ({ id }) => supportsModel(id)),
          exclude,
          family,
        }),
        selection("earliest-limited"),
      ).pipe(Option.filter(() => !usableOnly)),
    ),
  );

  const rebind = Option.all({ key: affinityKey, choice: chosen }).pipe(
    Option.filter(({ choice }) => !Option.contains(bound, choice.account.id)),
  );

  yield* Option.match(rebind, {
    onNone: () => Effect.void,
    onSome: ({ key, choice }) =>
      writeBinding({ owner, provider, affinityKey: key, accountId: choice.account.id }),
  });

  yield* Effect.annotateCurrentSpan({
    "model_accounts.provider": provider,
    "model_accounts.count": accounts.length,
    "model_accounts.usable": usable.length,
    "model_accounts.family": Option.getOrElse(family, () => "none"),
    "model_accounts.reason": Option.match(chosen, {
      onNone: () => "none",
      onSome: ({ reason }) => reason,
    }),
    "model_accounts.account_id": Option.match(chosen, {
      onNone: () => "none",
      onSome: ({ account }) => account.id,
    }),
    "model_accounts.excluded": HashSet.size(exclude),
  });

  return Option.map(chosen, ({ account }) => account);
});
