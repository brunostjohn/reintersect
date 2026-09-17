import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Array, Either, Option, ParseResult, pipe, Schema } from "effect";

const CLAUDE_CODE_KEYCHAIN_SERVICE = "Claude Code-credentials";
const DEVICE_ID_ANCHOR = "reintersect-local-device:";
const OPENAI_AUTH_CLAIM = "https://api.openai.com/auth";

export const CLAUDE_CODE_CREDENTIALS_FILE = "~/.claude/.credentials.json";
export const CODEX_AUTH_FILE = "~/.codex/auth.json";

const ClaudeCodeCredentialFileSchema = Schema.Struct({
  claudeAiOauth: Schema.Struct({
    accessToken: Schema.String,
    refreshToken: Schema.String,
    expiresAt: Schema.Number,
    subscriptionType: Schema.optional(Schema.String),
  }),
});

const CodexAuthFileSchema = Schema.Struct({
  tokens: Schema.Struct({
    id_token: Schema.String,
    access_token: Schema.String,
    refresh_token: Schema.String,
    account_id: Schema.optional(Schema.NullOr(Schema.String)),
  }),
});

const JwtExpirySchema = Schema.Struct({ exp: Schema.optional(Schema.Number) });

const IdTokenClaimsSchema = Schema.Struct({
  email: Schema.optional(Schema.String),
  [OPENAI_AUTH_CLAIM]: Schema.optional(
    Schema.Struct({ chatgpt_account_id: Schema.optional(Schema.String) }),
  ),
});

type LocalCredentialsProviderName = "claudeCode" | "codex";

export class LocalModelCredentialsDecodeError extends Schema.TaggedError<LocalModelCredentialsDecodeError>()(
  "LocalModelCredentialsDecodeError",
  {
    provider: Schema.Literal("claudeCode", "codex"),
    keyPaths: Schema.Array(Schema.String),
  },
) {
  get message() {
    return `local ${this.provider} credentials could not be decoded at: ${this.keyPaths.join(", ")}`;
  }
}

export interface ClaudeCodeLocalCredentials {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAt: Date | null;
  readonly accountId: null;
  readonly email: null;
  readonly deviceId: string;
}

export interface CodexLocalCredentials {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly idToken: string;
  readonly expiresAt: Date | null;
  readonly accountId: string | null;
  readonly email: string | null;
  readonly scope: null;
  readonly tokenType: "Bearer";
}

export interface LocalModelCredentialsSources {
  readonly claudeCode: "keychain" | "file" | "absent";
  readonly codex: "file" | "absent";
}

export interface LocalModelCredentials {
  readonly claudeCode: Option.Option<ClaudeCodeLocalCredentials>;
  readonly codex: Option.Option<CodexLocalCredentials>;
  readonly sources: LocalModelCredentialsSources;
}

export interface LocalModelCredentialsOptions {
  readonly execFile?: (file: string, args: readonly string[]) => Promise<string>;
  readonly readFile?: (path: string) => Promise<string>;
  readonly platform?: string;
  readonly hostname?: string;
  readonly home?: string;
}

type ResolvedOptions = Required<LocalModelCredentialsOptions>;

const execFileAsync = promisify(execFile);

const keyPathsOf = (error: ParseResult.ParseError) =>
  Array.map(ParseResult.ArrayFormatter.formatErrorSync(error), (issue) =>
    issue.path.length === 0 ? "(root)" : issue.path.map((segment) => String(segment)).join("."),
  );

interface DecodeEnvelopeOptions<A, I> {
  readonly schema: Schema.Schema<A, I>;
  readonly provider: LocalCredentialsProviderName;
  readonly text: string;
}

const decodeEnvelope = <A, I>({ schema, provider, text }: DecodeEnvelopeOptions<A, I>) => {
  const decoded = Schema.decodeUnknownEither(Schema.parseJson(schema))(text);

  if (Either.isRight(decoded)) return decoded.right;

  throw new LocalModelCredentialsDecodeError({ provider, keyPaths: keyPathsOf(decoded.left) });
};

const decodeClaims = Option.liftThrowable((token: string) => {
  const [, payload] = token.split(".");

  if (!payload) throw new Error("token has no payload segment");

  return atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
});

const accessTokenExpiry = (accessToken: string) =>
  pipe(
    decodeClaims(accessToken),
    Option.flatMap(Schema.decodeUnknownOption(Schema.parseJson(JwtExpirySchema))),
    Option.flatMapNullable((claims) => claims.exp),
    Option.map((exp) => new Date(exp * 1000)),
  );

const idTokenIdentity = (idToken: string) =>
  pipe(
    decodeClaims(idToken),
    Option.flatMap(Schema.decodeUnknownOption(Schema.parseJson(IdTokenClaimsSchema))),
    Option.map((claims) => ({
      email: claims.email ?? null,
      accountId: claims[OPENAI_AUTH_CLAIM]?.chatgpt_account_id ?? null,
    })),
    Option.getOrElse(() => ({ email: null, accountId: null })),
  );

const attemptText = async (read: () => Promise<string>) => {
  try {
    return pipe(
      Option.some(await read()),
      Option.filter((text) => text.trim().length > 0),
    );
  } catch {
    return Option.none<string>();
  }
};

interface ClaudeCodeSourceText {
  readonly source: "keychain" | "file";
  readonly text: string;
}

const readClaudeCodeSource = async (options: ResolvedOptions) => {
  const fromKeychain =
    options.platform === "darwin"
      ? await attemptText(() =>
          options.execFile("security", [
            "find-generic-password",
            "-s",
            CLAUDE_CODE_KEYCHAIN_SERVICE,
            "-w",
          ]),
        )
      : Option.none<string>();

  if (Option.isSome(fromKeychain)) {
    return Option.some<ClaudeCodeSourceText>({ source: "keychain", text: fromKeychain.value });
  }

  const fromFile = await attemptText(() =>
    options.readFile(join(options.home, ".claude", ".credentials.json")),
  );

  return Option.map(fromFile, (text): ClaudeCodeSourceText => ({ source: "file", text }));
};

const toClaudeCodeCredentials = (
  { claudeAiOauth }: Schema.Schema.Type<typeof ClaudeCodeCredentialFileSchema>,
  machineAnchor: string,
): ClaudeCodeLocalCredentials => ({
  accessToken: claudeAiOauth.accessToken,
  refreshToken: claudeAiOauth.refreshToken,
  expiresAt: new Date(claudeAiOauth.expiresAt),
  accountId: null,
  email: null,
  deviceId: createHash("sha256")
    .update(`${DEVICE_ID_ANCHOR}${claudeAiOauth.subscriptionType ?? ""}${machineAnchor}`)
    .digest("hex"),
});

const toCodexCredentials = ({
  tokens,
}: Schema.Schema.Type<typeof CodexAuthFileSchema>): CodexLocalCredentials => {
  const identity = idTokenIdentity(tokens.id_token);

  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    idToken: tokens.id_token,
    expiresAt: Option.getOrNull(accessTokenExpiry(tokens.access_token)),
    accountId: identity.accountId ?? tokens.account_id ?? null,
    email: identity.email,
    scope: null,
    tokenType: "Bearer",
  };
};

export const readLocalModelCredentials = async (
  options?: LocalModelCredentialsOptions,
): Promise<LocalModelCredentials> => {
  const resolved: ResolvedOptions = {
    execFile:
      options?.execFile ??
      (async (file, args) => (await execFileAsync(file, [...args])).stdout.toString()),
    readFile: options?.readFile ?? ((path) => readFile(path, "utf8")),
    platform: options?.platform ?? process.platform,
    hostname: options?.hostname ?? hostname(),
    home: options?.home ?? process.env.HOME ?? "",
  };

  const claudeCodeSource = await readClaudeCodeSource(resolved);
  const codexSource = await attemptText(() =>
    resolved.readFile(join(resolved.home, ".codex", "auth.json")),
  );

  return {
    claudeCode: Option.map(claudeCodeSource, ({ text }) =>
      toClaudeCodeCredentials(
        decodeEnvelope({ schema: ClaudeCodeCredentialFileSchema, provider: "claudeCode", text }),
        resolved.hostname,
      ),
    ),
    codex: Option.map(codexSource, (text) =>
      toCodexCredentials(decodeEnvelope({ schema: CodexAuthFileSchema, provider: "codex", text })),
    ),
    sources: {
      claudeCode: Option.match(claudeCodeSource, {
        onNone: () => "absent" as const,
        onSome: ({ source }) => source,
      }),
      codex: Option.isSome(codexSource) ? "file" : "absent",
    },
  };
};
