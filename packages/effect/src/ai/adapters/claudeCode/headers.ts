import { Array, pipe } from "effect";
import {
  CLAUDE_CODE_BETA,
  CLAUDE_CODE_USER_AGENT,
  OAUTH_BETA,
} from "#ai/adapters/claudeCode/constants";

const CREDENTIAL_HEADERS = ["x-api-key", "cookie", "set-cookie", "proxy-authorization"];
const BASELINE_BETAS = [CLAUDE_CODE_BETA, OAUTH_BETA];

const mergeBetas = (provided: string | null) =>
  pipe(
    [...BASELINE_BETAS, ...(provided ?? "").split(",")],
    Array.map((beta) => beta.trim()),
    Array.filter((beta) => beta.length > 0),
    Array.dedupe,
    Array.join(","),
  );

export interface ClaudeCodeHeadersOptions {
  accessToken: string;
  headers: Headers;
  sessionId: string;
}

export const buildHeaders = ({ accessToken, headers, sessionId }: ClaudeCodeHeadersOptions) => {
  const outgoing = new Headers(headers);

  for (const name of CREDENTIAL_HEADERS) outgoing.delete(name);
  outgoing.delete("content-length");

  outgoing.set("authorization", `Bearer ${accessToken}`);
  outgoing.set("user-agent", CLAUDE_CODE_USER_AGENT);
  outgoing.set("x-app", "cli");
  outgoing.set("x-claude-code-session-id", sessionId);
  outgoing.set("accept", "application/json");
  outgoing.set("anthropic-dangerous-direct-browser-access", "true");
  outgoing.set("anthropic-beta", mergeBetas(headers.get("anthropic-beta")));

  if (!outgoing.has("x-client-request-id")) {
    outgoing.set("x-client-request-id", crypto.randomUUID());
  }

  return outgoing;
};
