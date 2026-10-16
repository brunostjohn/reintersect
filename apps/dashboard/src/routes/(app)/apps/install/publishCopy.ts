import type { AppPublishRequest } from "./publishTypes";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

const nameOf = (name: string) => (name.length > 0 ? name : m.apps_install_publish_someone());

export interface PublishDecisionNotice {
  readonly tone: "success" | "neutral";
  readonly title: string;
  readonly body: string;
}

export const publishSummaryLine = (request: AppPublishRequest, workspace: string) =>
  request.published === null
    ? m.apps_install_publish_summary_first({
        requester: nameOf(request.requester.name),
        app: request.app.name,
        version: request.version.number,
        workspace,
      })
    : m.apps_install_publish_summary_update({
        requester: nameOf(request.requester.name),
        version: request.version.number,
        current: request.published.number,
        workspace,
      });

export const publishDecisionNotice = (request: AppPublishRequest) => {
  const person = nameOf(request.decision?.by.name ?? "");
  const date = request.decision === null ? "" : dateFormatter.format(request.decision.at);

  return Match.value(request.status).pipe(
    Match.when(
      "approved",
      (): PublishDecisionNotice => ({
        tone: "success",
        title: m.apps_install_publish_approved_title({ app: request.app.name }),
        body: m.apps_install_publish_approved_body({
          person,
          version: request.decision?.publishedVersionNumber ?? request.version.number,
          date,
        }),
      }),
    ),
    Match.when(
      "declined",
      (): PublishDecisionNotice => ({
        tone: "neutral",
        title: m.apps_install_publish_declined_title({ app: request.app.name }),
        body: m.apps_install_publish_declined_body({ person, date }),
      }),
    ),
    Match.when(
      "superseded",
      (): PublishDecisionNotice => ({
        tone: "neutral",
        title: m.apps_install_publish_superseded_title(),
        body: m.apps_install_publish_superseded_body({
          requester: nameOf(request.requester.name),
          app: request.app.name,
        }),
      }),
    ),
    Match.orElse(() => undefined),
  );
};
