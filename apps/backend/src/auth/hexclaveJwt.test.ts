import { createPublicKey, type JsonWebKey, verify } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { PrismaClientService } from "@reintersect/database";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { Array, Effect, Layer, Option } from "effect";
import { hexclaveJwtPlugin } from "#auth/hexclaveJwt";

const BASE_URL = "http://localhost:3999";
const SECRET = "a-test-secret-that-is-long-enough-for-better-auth";

const makeAuth = () =>
  betterAuth({
    database: memoryAdapter({ user: [], session: [], account: [], verification: [], JWKS: [] }),
    baseURL: BASE_URL,
    basePath: "/auth",
    secret: SECRET,
    emailAndPassword: { enabled: true },
    plugins: [hexclaveJwtPlugin(BASE_URL)],
  });

const signUp = async (auth: ReturnType<typeof makeAuth>) => {
  const { headers, response } = await auth.api.signUpEmail({
    body: { email: "ana@acme.com", password: "correct-horse-battery", name: "Ana Ruiz" },
    returnHeaders: true,
  });
  const cookie = headers
    .getSetCookie()
    .map((setCookie) => setCookie.split(";")[0])
    .join("; ");

  return { user: response.user, headers: new Headers({ cookie }) };
};

const get = (auth: ReturnType<typeof makeAuth>, path: string, headers = new Headers()) =>
  auth.handler(new Request(`${BASE_URL}/auth${path}`, { headers }));

const decodeSegment = (segment: string) =>
  JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<string, unknown>;

const verifyAgainstJwks = (token: string, keys: ReadonlyArray<JsonWebKey>) => {
  const [header = "", payload = "", signature = ""] = token.split(".");
  const { kid } = decodeSegment(header);
  const jwk = Option.getOrThrow(Array.findFirst(keys, (key) => key.kid === kid));

  return verify(
    null,
    Buffer.from(`${header}.${payload}`),
    createPublicKey({ key: jwk, format: "jwk" }),
    Buffer.from(signature, "base64url"),
  );
};

describe("Hexclave JWT plugin", () => {
  it("mints a short-lived token for Hexclave that verifies against the published JWKS", async () => {
    const auth = makeAuth();
    const { user, headers } = await signUp(auth);

    const tokenResponse = await get(auth, "/token", headers);
    const { token } = (await tokenResponse.json()) as { token: string };
    const { keys } = (await (await get(auth, "/jwks")).json()) as {
      keys: ReadonlyArray<JsonWebKey>;
    };
    const claims = decodeSegment(token.split(".")[1] ?? "");
    const session = await auth.api.getSession({ headers });

    expect(tokenResponse.status).toBe(200);
    expect(verifyAgainstJwks(token, keys)).toBe(true);
    expect(claims).toMatchObject({
      iss: BASE_URL,
      aud: "hexclave",
      sub: user.id,
      sid: session?.session.id,
      email: "ana@acme.com",
      email_verified: false,
      name: "Ana Ruiz",
    });
    expect(Number(claims.exp) - Number(claims.iat)).toBe(15 * 60);
  });

  it("refuses to mint a token without a session", async () => {
    expect((await get(makeAuth(), "/token")).status).toBe(401);
  });

  it("leaves get-session without a JWT header", async () => {
    const auth = makeAuth();
    const { headers } = await signUp(auth);

    const response = await get(auth, "/get-session", headers);

    expect(response.headers.has("set-auth-jwt")).toBe(false);
  });

  it.scoped("stores its signing keys in the existing jwks table through Prisma", () =>
    Effect.gen(function* () {
      const prisma = yield* PrismaClientService;

      const auth = betterAuth({
        database: prismaAdapter(prisma, { provider: "postgresql" }),
        baseURL: BASE_URL,
        basePath: "/auth",
        secret: SECRET,
        plugins: [hexclaveJwtPlugin(BASE_URL)],
      });
      const signed = yield* Effect.promise(() =>
        auth.api.signJWT({ body: { payload: { sub: "user-1" } } }),
      );
      const jwks = yield* Effect.promise(() => auth.api.getJwks());

      expect(signed.token.split(".")).toHaveLength(3);
      expect(jwks.keys).toHaveLength(1);
    }).pipe(
      Effect.provide(
        createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
      ),
    ),
  );
});
