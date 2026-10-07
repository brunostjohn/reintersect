import type { Tool } from "@effect/ai";
import type { BrowserOp } from "#services/codingBrowserProtocol";
import type { BrowserNetworkRequestResult } from "./browserInspectSchemas";
import type { BrowserFind, BrowserNetworkRequest, BrowserWaitFor } from "./tools";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option, Predicate, Ref, Schema } from "effect";
import { browserOp } from "#services/codingBrowserSession";
import { CodingWorkspace } from "#services/codingWorkspace";
import { BrowserActionResult, BrowserFindResult } from "./browserSchemas";
import { CodingConversationContext } from "./context";
import { CodingActionableError } from "./errors";

interface RequestBrowserOptions<A, I> {
  readonly op: BrowserOp;
  readonly params: object;
  readonly result: Schema.Schema<A, I>;
  readonly timeoutMs?: number;
}

export const requestBrowser = Effect.fn("ai.requestBrowser")(function* <A, I>({
  op,
  params,
  result,
  timeoutMs,
}: RequestBrowserOptions<A, I>) {
  const workspace = yield* CodingWorkspace;
  const db = yield* PrismaService;
  const { memberId, orgId } = yield* CurrentUser;
  const { attributionMemberId } = yield* CodingConversationContext;

  const lease = yield* workspace.sandbox();
  const timeZone = Effect.gen(function* () {
    const attributed =
      attributionMemberId === undefined ? undefined : yield* Ref.get(attributionMemberId);
    const member = yield* db.member.findFirst({
      where: { id: attributed ?? memberId, organizationId: orgId },
      select: { timeZone: true },
    });

    return Option.fromNullable(member?.timeZone);
  }).pipe(
    Effect.catchTag("PrismaConnectionError", (error) =>
      Effect.logWarning("The browser could not read the member time zone", {
        message: error.message,
      }).pipe(Effect.as(Option.none<string>())),
    ),
  );
  const value = yield* browserOp({ lease, request: { op, params, timeoutMs }, timeZone });

  return yield* Schema.decodeUnknown(result)(value).pipe(
    Effect.catchTag("ParseError", (error) =>
      Effect.fail(
        new CodingActionableError({
          code: "BROWSER_FAILED",
          message: "The browser returned a result this tool could not read.",
          context: error.message.slice(0, 2000),
          suggestedRecovery: "Retry once, then call BrowserSnapshot to read the page state.",
        }),
      ),
    ),
  );
});

interface BrowserActionOptions<A, I> {
  readonly op: BrowserOp;
  readonly result: Schema.Schema<A, I>;
}

export const browserActionLive =
  <A, I>({ op, result }: BrowserActionOptions<A, I>) =>
  (params: object) =>
    requestBrowser({ op, params, result });

export const BrowserFindLive = (input: Tool.Parameters<typeof BrowserFind>) =>
  requestBrowser({
    op: "find",
    params: { query: input.text, match: input.match },
    result: BrowserFindResult,
  });

export const BrowserWaitForLive = (input: Tool.Parameters<typeof BrowserWaitFor>) =>
  input.until !== "time" && (input.text ?? "").length === 0
    ? Effect.fail(
        new CodingActionableError({
          code: "BROWSER_FAILED",
          message: `until ${input.until} needs the text to wait for.`,
          suggestedRecovery: "Pass text, or use until time with seconds for a fixed pause.",
        }),
      )
    : requestBrowser({ op: "waitFor", params: input, result: BrowserActionResult });

const RawRequestPart = Schema.Struct({
  index: Schema.NonNegativeInt,
  part: Schema.String,
  value: Schema.Unknown,
});

export const BrowserNetworkRequestLive = (input: Tool.Parameters<typeof BrowserNetworkRequest>) =>
  requestBrowser({ op: "request", params: input, result: RawRequestPart }).pipe(
    Effect.map(({ index, part, value }): typeof BrowserNetworkRequestResult.Type => ({
      index,
      part,
      value: Predicate.isString(value) ? value : JSON.stringify(value, null, 2),
    })),
  );
