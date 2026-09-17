import { Schema } from "effect";
import { ModelProviderSchema } from "#schema/modelProvider";

export class LocalModelCredentialsStaleError extends Schema.TaggedError<LocalModelCredentialsStaleError>()(
  "LocalModelCredentialsStaleError",
  {
    provider: ModelProviderSchema,
  },
) {
  get message() {
    return `local ${this.provider} credentials are expired: run \`claude\` or \`codex\` once so the CLI refreshes its own credentials, then rerun. The sweep is resumable.`;
  }
}

export class LocalModelCredentialsUnreadableError extends Schema.TaggedError<LocalModelCredentialsUnreadableError>()(
  "LocalModelCredentialsUnreadableError",
  {
    reason: Schema.String,
  },
) {
  get message() {
    return `local model credentials could not be read: ${this.reason}`;
  }
}
