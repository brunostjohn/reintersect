import type { LiveSchema, Query } from "@reintersect/database/zero";

export const withDecisionContent = <TReturn>(
  query: Query<"teamMessageBoardPostDecision", LiveSchema, TReturn>,
) =>
  query
    .related("resolvedBy", (member) => member.related("user").one())
    .related("participants", (participants) =>
      participants
        .orderBy("rank", "asc")
        .related("member", (member) => member.related("user").one()),
    )
    .related("resources", (resources) => resources.orderBy("rank", "asc").related("resource"))
    .related("sourceRun", (run) => run.one());

export const withDecisionRevision = <TReturn>(
  query: Query<"teamMessageBoardPostDecision", LiveSchema, TReturn>,
) =>
  withDecisionContent(query).related("post", (post) =>
    post
      .related("team")
      .related("currentDecision", (current) =>
        current.related("resolvedBy", (member) => member.related("user")),
      ),
  );
