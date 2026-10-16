import type { DeployedVersion } from "./cliReports";
import { REINTERSECT_APP_RECONSENT_NOTE } from "@reintersect/api/apps";
import { Array, Effect, Option } from "effect";
import { IssueComments } from "./services";

const SHORT_SHA_LENGTH = 7;

const commentMarker = (appId: string) => `<!-- reintersect-deploy:${appId} -->`;

const playgroundCell = (playgroundUrl: string | null) =>
  Option.match(Option.fromNullable(playgroundUrl), {
    onNone: () => "Not available",
    onSome: (url) => `[Open the playground](${url})`,
  });

interface PreviewCommentOptions {
  readonly appId: string;
  readonly sha: string;
  readonly version: DeployedVersion;
}

const previewCommentBody = ({ appId, sha, version }: PreviewCommentOptions) =>
  Array.join(
    [
      commentMarker(appId),
      "### Reintersect preview",
      "",
      "| | |",
      "| --- | --- |",
      `| App | \`${appId}\` |`,
      `| Version | \`${version.id}\` (#${version.number}) |`,
      `| Status | ${version.status} |`,
      `| Playground | ${playgroundCell(version.playgroundUrl)} |`,
      "",
      `Deployed from ${sha.slice(0, SHORT_SHA_LENGTH)}.`,
      ...(version.reconsentRequired ? ["", REINTERSECT_APP_RECONSENT_NOTE] : []),
    ],
    "\n",
  );

export interface UpsertPreviewCommentOptions extends PreviewCommentOptions {
  readonly pullRequest: number;
}

export const upsertPreviewComment = Effect.fn("deployAction.upsertPreviewComment")(function* ({
  pullRequest,
  ...options
}: UpsertPreviewCommentOptions) {
  const comments = yield* IssueComments;

  const marker = commentMarker(options.appId);
  const body = previewCommentBody(options);
  const existing = yield* comments.list(pullRequest);

  return yield* Option.match(
    Array.findFirst(existing, (comment) => comment.authorIsBot && comment.body.includes(marker)),
    {
      onNone: () => comments.create({ issueNumber: pullRequest, body }),
      onSome: (comment) => comments.update({ commentId: comment.id, body }),
    },
  );
});
