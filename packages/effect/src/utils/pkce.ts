import { Effect } from "effect";
import { GenericError } from "#errors/index";

export const base64UrlEncode = (buffer: ArrayBuffer) => {
  const bytes = new Uint8Array(buffer);
  const binary = String.fromCharCode(...bytes);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const generateRandomString = (length: number) => {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes)
    .map((b) => chars[b % chars.length])
    .join("");
};

export const generatePkce = Effect.gen(function* () {
  const verifier = generateRandomString(43);
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const hash = yield* Effect.tryPromise({
    try: async () => await crypto.subtle.digest("SHA-256", data),
    catch: () => new GenericError({ message: "Failed to generate PKCE" }),
  });
  const challenge = base64UrlEncode(hash);

  return { verifier, challenge };
});

export const generateState = () =>
  base64UrlEncode(crypto.getRandomValues(new Uint8Array(32)).buffer);
