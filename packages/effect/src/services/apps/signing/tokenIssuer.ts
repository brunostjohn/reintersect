import type {
  AppInstallTokenSubject,
  IssueAppCallTokenOptions,
  IssueAppInteractionTokenOptions,
  VerifyAppCallTokenOptions,
} from "./types";
import { Effect, Either, Option } from "effect";
import { backendUrl } from "#utils/appUrl";
import {
  APP_CALL_TOKEN_TTL,
  APP_INSTALL_TOKEN_PREFIX,
  APP_INSTALL_TOKEN_TTL,
  APP_INTERACTION_TOKEN_PREFIX,
  APP_INTERACTION_TOKEN_TTL,
} from "./constants";
import { AppTokenInvalidError } from "./errors";
import { configuredJwtKey } from "./keys";
import {
  AppCallClaimsSchema,
  AppInstallClaimsSchema,
  AppInteractionClaimsSchema,
  installClaimsOf,
  installSubjectOf,
  mintToken,
  readToken,
} from "./tokens";

const AGENT_ACTOR_PREFIX = "agent:";

const unprefixed = (bearer: string, prefix: string) =>
  Option.liftPredicate(bearer, (token) => token.startsWith(prefix)).pipe(
    Option.map((token) => token.slice(prefix.length)),
  );

export class AppTokenIssuer extends Effect.Service<AppTokenIssuer>()(
  "@reintersect/effect/AppTokenIssuer",
  {
    effect: Effect.gen(function* () {
      const key = yield* configuredJwtKey;

      const keys = [key];
      const issuer = backendUrl;

      return {
        publicJwks: { keys: [key.publicJwk] },
        issueCallToken: Effect.fn("appTokenIssuer.issueCallToken")(function* (
          options: IssueAppCallTokenOptions,
        ) {
          yield* Effect.annotateCurrentSpan("app.install_id", options.installId);

          return yield* mintToken({
            key,
            kind: "call",
            issuer,
            audience: options.audience,
            ttl: APP_CALL_TOKEN_TTL,
            claims: {
              ...installClaimsOf(options),
              sub: options.memberId,
              ...(options.agentConversationId === undefined
                ? {}
                : { act: { sub: `${AGENT_ACTOR_PREFIX}${options.agentConversationId}` } }),
            },
          });
        }),
        issueInstallToken: Effect.fn("appTokenIssuer.issueInstallToken")(function* (
          options: AppInstallTokenSubject,
        ) {
          yield* Effect.annotateCurrentSpan("app.install_id", options.installId);

          const minted = yield* mintToken({
            key,
            kind: "install",
            issuer,
            audience: issuer,
            ttl: APP_INSTALL_TOKEN_TTL,
            claims: installClaimsOf(options),
          });

          return { ...minted, token: `${APP_INSTALL_TOKEN_PREFIX}${minted.token}` };
        }),
        issueInteractionToken: Effect.fn("appTokenIssuer.issueInteractionToken")(function* (
          options: IssueAppInteractionTokenOptions,
        ) {
          yield* Effect.annotateCurrentSpan("app.install_id", options.installId);
          yield* Effect.annotateCurrentSpan("app.block_id", options.blockId);

          const minted = yield* mintToken({
            key,
            kind: "interaction",
            issuer,
            audience: issuer,
            ttl: APP_INTERACTION_TOKEN_TTL,
            claims: {
              ...installClaimsOf(options),
              rei_block: options.blockId,
              rei_invocation: options.invocationId,
            },
          });

          return { ...minted, token: `${APP_INTERACTION_TOKEN_PREFIX}${minted.token}` };
        }),
        verifyCallToken: Effect.fn("appTokenIssuer.verifyCallToken")(function* (
          options: VerifyAppCallTokenOptions,
        ) {
          const claims = yield* readToken({
            keys,
            kind: "call",
            issuer,
            audience: options.audience,
            ttl: APP_CALL_TOKEN_TTL,
            token: options.token,
            schema: AppCallClaimsSchema,
          });

          return {
            ...installSubjectOf(claims),
            memberId: claims.sub,
            agentConversationId: Option.fromNullable(claims.act).pipe(
              Option.flatMap((actor) =>
                Option.liftPredicate(actor.sub, (sub) => sub.startsWith(AGENT_ACTOR_PREFIX)),
              ),
              Option.map((sub) => sub.slice(AGENT_ACTOR_PREFIX.length)),
            ),
          };
        }),
        verifyInstallToken: Effect.fn("appTokenIssuer.verifyInstallToken")(function* (
          bearer: string,
        ) {
          const token = yield* unprefixed(bearer, APP_INSTALL_TOKEN_PREFIX).pipe(
            Either.fromOption(
              () => new AppTokenInvalidError({ kind: "install", reason: "Malformed" }),
            ),
          );
          const claims = yield* readToken({
            keys,
            kind: "install",
            issuer,
            audience: issuer,
            ttl: APP_INSTALL_TOKEN_TTL,
            token,
            schema: AppInstallClaimsSchema,
          });

          return installSubjectOf(claims);
        }),
        verifyInteractionToken: Effect.fn("appTokenIssuer.verifyInteractionToken")(function* (
          bearer: string,
        ) {
          const token = yield* unprefixed(bearer, APP_INTERACTION_TOKEN_PREFIX).pipe(
            Either.fromOption(
              () => new AppTokenInvalidError({ kind: "interaction", reason: "Malformed" }),
            ),
          );
          const claims = yield* readToken({
            keys,
            kind: "interaction",
            issuer,
            audience: issuer,
            ttl: APP_INTERACTION_TOKEN_TTL,
            token,
            schema: AppInteractionClaimsSchema,
          });

          return {
            ...installSubjectOf(claims),
            blockId: claims.rei_block,
            invocationId: claims.rei_invocation,
          };
        }),
      };
    }),
  },
) {}
