import type { HttpServerRequest } from "@effect/platform";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { Paid } from "#middleware/paid/definition";
import type { TerminalCloseKey, TerminalOpenOptions, TerminalRouteParams } from "#terminal/types";
import { HttpServerResponse, Socket } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { SANDBOX_WORKSPACE_DIR } from "@reintersect/background-jobs/services";
import { agentConversationWritableBy, PrismaService } from "@reintersect/database";
import { TERMINAL_CLOSE_CODES } from "@reintersect/effect/codingTerminal";
import { Array, Clock, Effect, Option, pipe, Schedule } from "effect";
import { allowedOrigin } from "#cors";
import { AuthMiddlewareImpl } from "#middleware/auth/implementation";
import { makeOrgAndMemberCache, OrgMiddlewareImpl } from "#middleware/org/implementation";
import { makePaidCache, PaidMiddlewareImpl } from "#middleware/paid/implementation";
import { renewSandboxLease } from "#sandboxLeases/renew";
import { BetterAuth } from "#services/betterAuth";
import { bridgeTerminal } from "#terminal/bridge";
import { TerminalRegistry } from "#terminal/registry";
import {
  TerminalOriginRejectedError,
  TerminalSandboxUnavailableError,
  TerminalTabNotFoundError,
} from "#terminal/types";

const terminalTabInclude = {
  conversation: {
    include: {
      codingSandbox: { include: { repositories: { select: { localPath: true } } } },
    },
  },
} satisfies Prisma.MemberAgentConversationPanelTabInclude;

const TAB_LOOKUP_RETRY = Schedule.spaced("500 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

const closeWith = (socket: Socket.Socket, key: TerminalCloseKey) =>
  socket.writer.pipe(
    Effect.flatMap((write) => write(new Socket.CloseEvent(TERMINAL_CLOSE_CODES[key], key))),
    Effect.zipRight(Effect.annotateCurrentSpan("terminal.close_code", TERMINAL_CLOSE_CODES[key])),
    Effect.ignore,
  );

export class TerminalRelay extends Effect.Service<TerminalRelay>()(
  "@reintersect/backend/terminal/TerminalRelay",
  {
    effect: Effect.gen(function* () {
      const auth = yield* BetterAuth;
      const registry = yield* TerminalRegistry;

      const orgCache = yield* makeOrgAndMemberCache;
      const paidCache = yield* makePaidCache;

      const authenticate = PaidMiddlewareImpl({
        isPaid: (organizationId) => paidCache.getEither(organizationId),
        orgMiddleware: OrgMiddlewareImpl(AuthMiddlewareImpl(auth), (key) => orgCache.get(key)),
      });

      const findTab = Effect.fn("terminal.relay.findTab")(function* (
        actor: Paid,
        { conversationId, tabId }: TerminalRouteParams,
      ) {
        const db = yield* PrismaService;

        const tab = yield* db.memberAgentConversationPanelTab.findFirst({
          where: {
            id: tabId,
            memberId: actor.member.id,
            kind: "terminal",
            conversation: {
              id: conversationId,
              AND: [
                agentConversationWritableBy({
                  memberId: actor.member.id,
                  orgId: actor.org.id,
                  userId: actor.user.id,
                }),
              ],
            },
          },
          include: terminalTabInclude,
        });

        return Option.fromNullable(tab);
      });

      const open = Effect.fn("terminal.relay.open")(function* ({
        socket,
        actor,
        headers,
        params,
      }: TerminalOpenOptions) {
        const tab = yield* findTab(actor, params).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => new TerminalTabNotFoundError({ message: "Terminal not found" }),
              onSome: Effect.succeed,
            }),
          ),
          Effect.retry({
            schedule: TAB_LOOKUP_RETRY,
            while: (error) => error._tag === "TerminalTabNotFoundError",
          }),
        );
        const sandbox = yield* Option.fromNullable(tab.conversation.codingSandbox).pipe(
          Option.match({
            onNone: () => new TerminalSandboxUnavailableError({ reason: "sandbox_missing" }),
            onSome: Effect.succeed,
          }),
        );
        const now = yield* Clock.currentTimeMillis;

        if (
          sandbox.state !== "Running" ||
          sandbox.runtimeSessionId === null ||
          sandbox.previewMaxUntil === null ||
          sandbox.previewMaxUntil.getTime() <= now
        ) {
          return yield* new TerminalSandboxUnavailableError({ reason: "sandbox_not_running" });
        }

        const target = {
          ...params,
          connectionId: createId(),
          sandboxId: sandbox.id,
          sandboxName: sandbox.vercelSandboxName,
          runtimeSessionId: sandbox.runtimeSessionId,
          cwd: pipe(
            sandbox.repositories,
            Option.liftPredicate((repositories) => repositories.length === 1),
            Option.flatMap(Array.head),
            Option.match({
              onNone: () => SANDBOX_WORKSPACE_DIR,
              onSome: ({ localPath }) => localPath,
            }),
          ),
        };
        const leasedUntil = yield* renewSandboxLease({
          kind: "terminal",
          sandboxId: target.sandboxId,
          sandboxName: target.sandboxName,
          runtimeSessionId: target.runtimeSessionId,
          idleUntil: sandbox.terminalIdleUntil,
          maxUntil: sandbox.previewMaxUntil,
        }).pipe(Effect.catchTag("VercelSandboxNotFoundError", () => Effect.succeed(null)));

        if (leasedUntil === null) {
          return yield* new TerminalSandboxUnavailableError({ reason: "sandbox_not_running" });
        }

        const superseded = yield* registry.admit({
          ...params,
          memberId: actor.member.id,
          connectionId: target.connectionId,
        });
        const lookup = authenticate({ headers }).pipe(
          Effect.flatMap((current) => findTab(current, params)),
          Effect.catchTags({
            UnauthorizedError: () => Effect.succeedNone,
            UnpaidError: () => Effect.succeedNone,
          }),
        );

        yield* bridgeTerminal({ socket, actor, target, superseded, lookup });
      });

      const connect = Effect.fn("terminal.relay.connect")(function* (
        request: HttpServerRequest.HttpServerRequest,
        params: TerminalRouteParams,
      ) {
        yield* Option.fromNullable(request.headers.origin).pipe(
          Option.filter(allowedOrigin),
          Option.match({
            onNone: () => new TerminalOriginRejectedError({ message: "Origin not allowed" }),
            onSome: () => Effect.void,
          }),
        );

        const actor = yield* authenticate({ headers: request.headers });

        yield* Effect.annotateCurrentSpan({
          "conversation.id": params.conversationId,
          "terminal.tab_id": params.tabId,
        });

        const socket = yield* request.upgrade;

        yield* open({ socket, actor, headers: request.headers, params }).pipe(
          Effect.catchTags({
            TerminalTabNotFoundError: () => closeWith(socket, "tabClosed"),
            TerminalSandboxUnavailableError: ({ reason }) =>
              Effect.annotateCurrentSpan("terminal.sandbox_unavailable", reason).pipe(
                Effect.zipRight(closeWith(socket, "sandboxNotRunning")),
              ),
            TerminalCapacityError: () => closeWith(socket, "capacity"),
          }),
          Effect.catchAll((error) =>
            Effect.logWarning("Terminal connection unavailable").pipe(
              Effect.annotateLogs("error", error._tag),
              Effect.zipRight(closeWith(socket, "upstreamUnavailable")),
            ),
          ),
        );

        return HttpServerResponse.empty();
      }, Effect.scoped);

      return { connect };
    }),
    dependencies: [TerminalRegistry.Default],
  },
) {}
