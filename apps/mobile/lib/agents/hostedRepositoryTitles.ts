import { m } from "@reintersect/copy/messages";
import { Match, Option, Schema } from "effect";

const ListedOutput = Schema.Struct({ repositories: Schema.Array(Schema.Unknown) });

const AnsweredOutput = Schema.Struct({
  status: Schema.String,
  repository: Schema.optional(Schema.Struct({ provider: Schema.String })),
});

const ACTIONS: Readonly<Record<string, () => string>> = {
  CreateHostedRepository: () => m.agents_activity_hosted_repository_action_create(),
  CloneHostedRepository: () => m.agents_activity_hosted_repository_action_clone(),
  PullHostedRepository: () => m.agents_activity_hosted_repository_action_pull(),
  PushHostedRepository: () => m.agents_activity_hosted_repository_action_push(),
};

interface HostedRepositoryTitleOptions {
  readonly name: string;
  readonly output: unknown;
}

const listedTitle = (output: unknown) =>
  Option.map(Schema.decodeUnknownOption(ListedOutput)(output), ({ repositories }) =>
    repositories.length === 0
      ? m.agents_activity_hosted_repository_found_none()
      : m.agents_activity_hosted_repository_found({ count: repositories.length }),
  );

const answeredTitle = (name: string, output: unknown) =>
  Option.flatMap(Schema.decodeUnknownOption(AnsweredOutput)(output), ({ status, repository }) =>
    Match.value(name).pipe(
      Match.when(
        () => status === "refused",
        () =>
          Option.map(Option.fromNullable(ACTIONS[name]), (action) =>
            m.agents_activity_hosted_repository_refused({ action: action() }),
          ),
      ),
      Match.when("CreateHostedRepository", () =>
        Option.some(
          repository?.provider === "github"
            ? m.agents_activity_hosted_repository_created_on_github()
            : m.agents_activity_hosted_repository_created_stored(),
        ),
      ),
      Match.when("CloneHostedRepository", () =>
        Option.some(m.agents_activity_hosted_repository_cloned()),
      ),
      Match.when("PullHostedRepository", () =>
        Option.some(m.agents_activity_hosted_repository_pulled()),
      ),
      Match.when("PushHostedRepository", () =>
        Option.some(m.agents_activity_hosted_repository_pushed()),
      ),
      Match.orElse(() => Option.none<string>()),
    ),
  );

export const hostedRepositoryTitle = ({ name, output }: HostedRepositoryTitleOptions) =>
  Option.getOrUndefined(
    name === "ListHostedRepositories" ? listedTitle(output) : answeredTitle(name, output),
  );
