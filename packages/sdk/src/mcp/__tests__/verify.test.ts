import { describe, expect, it } from "@effect/vitest";
import { verifyReintersectToken } from "@reintersect/sdk/mcp";
import { Effect, Exit, TestClock } from "effect";
import { JWKS_REFRESH_MIN_AGE } from "#mcp/constants";
import { makeKeyring } from "#mcp/jwks";
import { callClaims, ISSUER, jwksFetch, makeSigner } from "./tokens";

const AUDIENCE = "https://launchpad.example.com/mcp";

const bearer = (token: string) =>
  new Request(AUDIENCE, { method: "POST", headers: { authorization: `Bearer ${token}` } });

describe("verifyReintersectToken", () => {
  it("accepts a Reintersect call token and maps its claims to AuthInfo", async () => {
    const signer = await makeSigner("key_1");
    const calls: Array<string> = [];
    const verify = verifyReintersectToken({
      audience: AUDIENCE,
      fetch: jwksFetch(() => signer.jwks, calls),
    });
    const token = await signer.sign(callClaims(AUDIENCE, { act: { sub: "agent:conv_7" } }));
    const authInfo = await verify(bearer(token));

    expect(authInfo).toMatchObject({
      token,
      clientId: "reintersect",
      scopes: ["tools:call", "memories:read"],
      extra: {
        reintersect: {
          memberId: "member_1",
          workspaceId: "ws_1",
          installId: "inst_1",
          appId: "app_1",
          tokenId: "jti_1",
          agentConversationId: "conv_7",
        },
      },
    });
    expect(authInfo?.resource.href).toBe(AUDIENCE);
    expect(calls).toEqual([`${ISSUER}/.well-known/reintersect/jwks.json`]);
    expect(await verify(new Request(AUDIENCE), token)).toMatchObject({ token });
    expect(calls).toHaveLength(1);
  });

  it("returns undefined for refused tokens and missing bearers", async () => {
    const signer = await makeSigner("key_1");
    const verify = verifyReintersectToken({
      audience: AUDIENCE,
      fetch: jwksFetch(() => signer.jwks, []),
    });

    expect(await verify(bearer(await signer.sign(callClaims(AUDIENCE))))).toBeDefined();
    expect(await verify(bearer(await signer.sign(callClaims(`${AUDIENCE}/x`))))).toBeUndefined();
    expect(await verify(new Request(AUDIENCE))).toBeUndefined();
    expect(() => verifyReintersectToken({ audience: "launchpad" })).toThrow(/absolute audience/u);
  });

  it("refuses a token minted for another app when the app's id is given", async () => {
    const signer = await makeSigner("key_1");
    const verifyFor = (appId: string) =>
      verifyReintersectToken({
        audience: AUDIENCE,
        appId,
        fetch: jwksFetch(() => signer.jwks, []),
      });
    const token = await signer.sign(callClaims(AUDIENCE));

    expect(await verifyFor("app_1")(bearer(token))).toMatchObject({ token });
    expect(await verifyFor("app_other")(bearer(token))).toBeUndefined();
  });

  it("throttles key refetches for unknown key ids", async () => {
    const first = await makeSigner("key_1");
    const second = await makeSigner("key_2");
    const calls: Array<string> = [];
    const verify = verifyReintersectToken({
      audience: AUDIENCE,
      issuer: `${ISSUER}/`,
      fetch: jwksFetch(() => first.jwks, calls),
    });

    expect(await verify(bearer(await first.sign(callClaims(AUDIENCE))))).toBeDefined();
    expect(await verify(bearer(await second.sign(callClaims(AUDIENCE))))).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it.effect("picks up rotated keys once the refresh window has passed", () =>
    Effect.gen(function* () {
      const first = yield* Effect.promise(() => makeSigner("key_1"));
      const second = yield* Effect.promise(() => makeSigner("key_2"));

      const calls: Array<string> = [];
      const keyring = yield* makeKeyring(
        jwksFetch(() => (calls.length > 1 ? second.jwks : first.jwks), calls),
      );

      yield* keyring.find(ISSUER, "key_1");
      expect(Exit.isFailure(yield* Effect.exit(keyring.find(ISSUER, "key_2")))).toBe(true);
      yield* TestClock.adjust(JWKS_REFRESH_MIN_AGE);
      yield* keyring.find(ISSUER, "key_2");
      expect(calls).toHaveLength(2);
    }),
  );
});
