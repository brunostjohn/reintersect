import { createHash, createHmac } from "node:crypto";
import { Clock, Effect, Schema } from "effect";
import { SANDBOX_WORKSPACE_DIR } from "./codingWorkspaceTypes";

export const ATTACHMENT_CREDENTIAL_TTL_SECONDS = 3600;
export const ATTACHMENT_CREDENTIAL_DIRECTORY = `${SANDBOX_WORKSPACE_DIR}/.reintersect-attachments`;
export const ATTACHMENT_CREDENTIAL_PATH = `${ATTACHMENT_CREDENTIAL_DIRECTORY}/credentials.json`;
export const ATTACHMENT_PROFILE_PATH = `${ATTACHMENT_CREDENTIAL_DIRECTORY}/config`;
export const ATTACHMENT_PROFILE = "reintersect-attachments";

export class CodingWorkspaceAttachmentCredentialError extends Schema.TaggedError<CodingWorkspaceAttachmentCredentialError>()(
  "CodingWorkspaceAttachmentCredentialError",
  { message: Schema.String },
) {}

interface MintAttachmentCredentialsOptions {
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly endpoint: string;
  readonly bucket: string;
  readonly organizationId: string;
  readonly conversationId: string;
}

export const mintAttachmentCredentials = Effect.fn("codingWorkspace.mintAttachmentCredentials")(
  function* (options: MintAttachmentCredentialsOptions) {
    const accessKeyId = options.accessKeyId.trim();
    const secretAccessKey = options.secretAccessKey.trim();
    const bucket = options.bucket.trim();
    const endpoint = yield* Effect.try({
      try: () => new URL(options.endpoint.trim()),
      catch: () =>
        new CodingWorkspaceAttachmentCredentialError({ message: "Invalid R2 endpoint." }),
    });
    const account = /^([a-z0-9]+)(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com$/.exec(
      endpoint.hostname,
    )?.[1];
    if (
      !account ||
      accessKeyId === "" ||
      secretAccessKey === "" ||
      bucket === "" ||
      endpoint.protocol !== "https:" ||
      endpoint.username !== "" ||
      endpoint.password !== "" ||
      endpoint.port !== "" ||
      endpoint.pathname !== "/" ||
      endpoint.search !== "" ||
      endpoint.hash !== "" ||
      !/^[a-zA-Z0-9_-]+$/.test(options.organizationId) ||
      !/^[a-zA-Z0-9_-]+$/.test(options.conversationId)
    ) {
      return yield* new CodingWorkspaceAttachmentCredentialError({
        message:
          "Attachment credentials require an R2 account endpoint and exact conversation scope.",
      });
    }

    const issuedAt = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    const expiresAt = issuedAt + ATTACHMENT_CREDENTIAL_TTL_SECONDS;
    const payload = {
      bucket,
      scope: "object-read-only",
      paths: {
        prefixPaths: [`${options.organizationId}/${options.conversationId}/`],
        objectPaths: [],
      },
      sub: account,
      iss: accessKeyId,
      aud: endpoint.host,
      iat: issuedAt,
      exp: expiresAt,
    };
    const unsigned = [
      Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
      Buffer.from(JSON.stringify(payload)).toString("base64url"),
    ].join(".");
    const signature = createHmac("sha256", secretAccessKey).update(unsigned).digest("base64url");
    const jwt = `${unsigned}.${signature}`;

    return {
      Version: 1,
      AccessKeyId: accessKeyId,
      SecretAccessKey: createHash("sha256").update(jwt).digest("hex"),
      SessionToken: Buffer.from(`jwt/${jwt}`).toString("base64"),
      Expiration: new Date(expiresAt * 1000).toISOString(),
    };
  },
);
