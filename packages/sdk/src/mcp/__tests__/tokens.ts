import { Encoding } from "effect";

export const ISSUER = "https://api.reintersect.com";

export interface TestSigner {
  readonly kid: string;
  readonly jwks: { readonly keys: ReadonlyArray<JsonWebKey & { readonly kid: string }> };
  readonly sign: (
    claims: Record<string, unknown>,
    header?: Record<string, unknown>,
  ) => Promise<string>;
}

const segment = (value: unknown) => Encoding.encodeBase64Url(JSON.stringify(value));

export const makeSigner = async (kid: string): Promise<TestSigner> => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);

  return {
    kid,
    jwks: { keys: [{ ...publicJwk, kid, alg: "ES256", use: "sig" }] },
    sign: async (claims, header = {}) => {
      const input = `${segment({ alg: "ES256", typ: "rei-call+jwt", kid, ...header })}.${segment(claims)}`;
      const signature = await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        pair.privateKey,
        new TextEncoder().encode(input),
      );

      return `${input}.${Encoding.encodeBase64Url(new Uint8Array(signature))}`;
    },
  };
};

export const callClaims = (audience: string, overrides: Record<string, unknown> = {}) => {
  const iat = Math.floor(Date.now() / 1000);

  return {
    iss: ISSUER,
    aud: audience,
    iat,
    exp: iat + 300,
    jti: "jti_1",
    sub: "member_1",
    rei_install: "inst_1",
    rei_app: "app_1",
    rei_workspace: "ws_1",
    scope: "tools:call  memories:read",
    ...overrides,
  };
};

export const jwksFetch =
  (documents: () => unknown, calls: Array<string>): typeof fetch =>
  (input) => {
    calls.push(String(input));
    return Promise.resolve(Response.json(documents()));
  };
