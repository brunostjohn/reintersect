import type { ModelProvider } from "@reintersect/database";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

const PROVIDER_NAMES = {
  AnthropicClaudeCode: "Claude Code",
  OpenAICodex: "OpenAI Codex",
} as const satisfies Record<ModelProvider, string>;

export interface HarnessAccountLabelOptions {
  readonly userId: string;
  readonly provider: ModelProvider;
  readonly accountRowId: string;
}

export const harnessAccountLabel = Effect.fn("harness.accountLabel")(function* ({
  userId,
  provider,
  accountRowId,
}: HarnessAccountLabelOptions) {
  const db = yield* PrismaService;

  const row = yield* db.thirdPartyModelAuth
    .findFirst({
      where: { id: accountRowId, userId },
      select: { accountEmail: true, organizationName: true, planName: true },
    })
    .pipe(
      Effect.tapError((error) =>
        Effect.logWarning("Failed to read the account label", {
          accountId: accountRowId,
          errorTag: error._tag,
        }),
      ),
      Effect.orElseSucceed(() => null),
      Effect.map(Option.fromNullable),
    );
  const account = row.pipe(
    Option.flatMapNullable(({ accountEmail }) => accountEmail),
    Option.orElse(() => Option.flatMapNullable(row, ({ organizationName }) => organizationName)),
    Option.getOrElse(() => PROVIDER_NAMES[provider]),
  );

  return Option.match(
    Option.flatMapNullable(row, ({ planName }) => planName),
    {
      onNone: () => account,
      onSome: (plan) => m.agents_account_switch_account_with_plan({ account, plan }),
    },
  );
});
