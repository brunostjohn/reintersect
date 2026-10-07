import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type { HarnessSandboxSession } from "@reintersect/effect/services";
import { HarnessCredentialBrokerError } from "@reintersect/effect/services";
import { Array, Effect, Record, Redacted } from "effect";

export const CHATGPT_ACCOUNT_ID_HEADER = "ChatGPT-Account-ID";

const ACCOUNT_HEADER = CHATGPT_ACCOUNT_ID_HEADER.toLowerCase();
const HEADER_RULE_FAILED = "The sandbox could not rewrite the ChatGPT account header";
const HEADER_RULE_MISSING = "No request transformation carries the switched Codex credential";

const carries = (token: string) => (rule: HarnessV1RequestTransformation) =>
  Record.some(rule.transform.headers, (value) => value.includes(token));

const setsAccount = (rule: HarnessV1RequestTransformation) =>
  Record.some(rule.transform.headers, (_value, name) => name.toLowerCase() === ACCOUNT_HEADER);

interface ChatgptAccountRuleOptions {
  readonly token: string;
  readonly accountId: string;
}

export const chatgptAccountRules = ({ token, accountId }: ChatgptAccountRuleOptions) => ({
  install: (installed: ReadonlyArray<HarnessV1RequestTransformation>) =>
    Array.map(Array.filter(installed, carries(token)), (rule) => ({
      ...rule,
      transform: {
        headers: {
          ...Record.filter(
            rule.transform.headers,
            (_value, name) => name.toLowerCase() !== ACCOUNT_HEADER,
          ),
          [CHATGPT_ACCOUNT_ID_HEADER]: accountId,
        },
      },
    })),
  replaced: (rule: HarnessV1RequestTransformation) => carries(token)(rule) && !setsAccount(rule),
});

export interface RewriteChatgptAccountOptions {
  readonly harnessSandbox: HarnessSandboxSession;
  readonly accessToken: Redacted.Redacted<string>;
  readonly accountId: string;
}

export const rewriteChatgptAccount = Effect.fn("harness.rewriteChatgptAccount")(function* ({
  harnessSandbox,
  accessToken,
  accountId,
}: RewriteChatgptAccountOptions) {
  const add = yield* Effect.fromNullable(harnessSandbox.session.addRequestTransformations).pipe(
    Effect.mapError(() => new HarnessCredentialBrokerError({ message: HEADER_RULE_FAILED })),
  );

  const rules = chatgptAccountRules({ token: Redacted.value(accessToken), accountId });
  const rewritten = rules.install(yield* harnessSandbox.installedTransformations);

  if (Array.isEmptyReadonlyArray(rewritten))
    return yield* new HarnessCredentialBrokerError({ message: HEADER_RULE_MISSING });

  yield* Effect.tryPromise({
    try: () => Promise.resolve(add(rewritten)),
    catch: () => new HarnessCredentialBrokerError({ message: HEADER_RULE_FAILED }),
  });
  yield* harnessSandbox.withdrawRequestTransformations(rules.replaced);
});
