import { Slack } from "@reintersect/effect/services";
import { Effect } from "effect";
import { CHAT_IMPORT_IMAGE_MAX_BYTES } from "#chatImport/constants";
import { applyWorkspaceLogo } from "#chatImport/images/workspaceLogo";

interface ApplySlackWorkspaceLogoOptions {
  readonly importId: string;
}

export const applySlackWorkspaceLogo = Effect.fn("chatImport.applySlackWorkspaceLogo")(function* ({
  importId,
}: ApplySlackWorkspaceLogoOptions) {
  const slack = yield* Slack;

  yield* applyWorkspaceLogo({
    importId,
    download: (url) => slack.downloadImage({ url, maxBytes: CHAT_IMPORT_IMAGE_MAX_BYTES }),
  });
});
