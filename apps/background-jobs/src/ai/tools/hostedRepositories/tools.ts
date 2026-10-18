import { Tool, Toolkit } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import {
  CloneHostedRepositoryOutput,
  CreateHostedRepositoryOutput,
  ListHostedRepositoriesOutput,
  PullHostedRepositoryOutput,
  PushHostedRepositoryOutput,
} from "@reintersect/database/agentTranscript";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  AnalyticsService,
  CurrentUser,
  HostedRepositories,
  S3Service,
} from "@reintersect/effect/services";
import { Schema, Scope } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingWorkspace } from "#services/codingWorkspace";
import { HostedRepositoryTurn } from "./context";
import {
  CloneHostedRepositoryParameters,
  CreateHostedRepositoryParameters,
  ListHostedRepositoriesParameters,
  PullHostedRepositoryParameters,
  PushHostedRepositoryParameters,
} from "./schemas";

const ReadDependencies = [HostedRepositories, CurrentUser, HostedRepositoryTurn];

const SandboxDependencies = [
  ...ReadDependencies,
  CodingWorkspace,
  CodingConversationContext,
  Scope.Scope,
  PrismaService,
  AnalyticsService,
  S3Service,
];

const ListHostedRepositories = Tool.make("ListHostedRepositories", {
  description:
    "List the git repositories Reintersect keeps for this workspace that the member may use: every one for a workspace admin, otherwise the ones they created and the ones linked to apps they own. Each entry has its repositoryId, provider (github, or code_storage when Reintersect stores it), url (the GitHub page, or null when Reintersect stores it), default branch, last pushed commit and linked appId, newest push first, at most 50. Call it before you build or change a Reintersect app: when the app already has a repository, clone it with CloneHostedRepository instead of starting over.",
  dependencies: ReadDependencies,
  parameters: ListHostedRepositoriesParameters,
  success: ListHostedRepositoriesOutput,
  failure: Schema.Any,
})
  .annotate(Tool.Title, "List hosted repositories")
  .annotate(InvocationStatus, {
    invoking: "Looking up repositories",
    invoked: "Looked up repositories",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const CreateHostedRepository = Tool.make("CreateHostedRepository", {
  description:
    "Create the repository that keeps a Reintersect app's source after this conversation, and push the app's project folder at `path` to it. With provider code_storage, Reintersect stores it and no GitHub repository is created; pass that when the member wants the source kept in Reintersect or doesn't want a new GitHub repository. Otherwise it is a private repository in the workspace's GitHub organization when Reintersect can create one there, and one Reintersect stores (provider code_storage) when it can't; the member can move a stored repository to GitHub from the app's settings. When GitHub wasn't used, githubUnavailableReason says why and githubFix carries the reason and, when an install or permission change fixes it, a url: tell the member in one plain sentence why GitHub wasn't used and give them githubFix.url when it is set. With appId it also links the repository to that app. It first adds a reintersect.toml when the folder has none, so a Reintersect sandbox can install the project later; workspaceConfiguration says whether the file was added or already there. The first push creates the default branch from the folder's history, committing files that aren't committed yet, and refuses files that look like secrets. Later changes go up with PushHostedRepository, which fast-forwards the default branch and never forces. Don't create a second repository for an app that has one: ListHostedRepositories and ShowAppPreview's sourceRepository tell you.",
  dependencies: SandboxDependencies,
  parameters: CreateHostedRepositoryParameters,
  success: CreateHostedRepositoryOutput,
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Create hosted repository")
  .annotate(InvocationStatus, {
    invoking: "Creating the repository",
    invoked: "Created the repository",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

const CloneHostedRepository = Tool.make("CloneHostedRepository", {
  description:
    "Clone a repository Reintersect keeps into the sandbox to keep working on it, such as an app built in an earlier conversation. It checks out the default branch with its history. A fresh clone (cloned) then runs the repository's reintersect.toml setup, as OpenRepository does, to install the tools it pins and its dependencies; RunCommand puts those tools on PATH for every command whose cwd is inside the clone. setup says whether it completed, was skipped because there is no reintersect.toml, or failed, with the output and how to fix it. A failed setup leaves the clone in place. A clone that is already there is left as it is (already-cloned), so pull it with PullHostedRepository before you change it. A repository without commits is set up empty (initialized-empty): build in that folder and PushHostedRepository makes its first push. Your shell can't reach the remote, so use these tools for every fetch and push.",
  dependencies: SandboxDependencies,
  parameters: CloneHostedRepositoryParameters,
  success: CloneHostedRepositoryOutput,
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Clone hosted repository")
  .annotate(InvocationStatus, {
    invoking: "Cloning the repository",
    invoked: "Cloned the repository",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true);

const PullHostedRepository = Tool.make("PullHostedRepository", {
  description:
    "Fetch the default branch and fast-forward the clone at `path` to it. It never merges or rebases: when the clone's commits and the remote's have diverged it answers diverged and leaves your files alone, with origin/<branch> fetched so you can rebase onto it and push again.",
  dependencies: SandboxDependencies,
  parameters: PullHostedRepositoryParameters,
  success: PullHostedRepositoryOutput,
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Pull hosted repository")
  .annotate(InvocationStatus, {
    invoking: "Pulling the latest changes",
    invoked: "Pulled the latest changes",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true);

const PushHostedRepository = Tool.make("PushHostedRepository", {
  description:
    "Commit the changes in the clone at `path` that aren't committed yet and push its HEAD to the repository's default branch. The push only fast-forwards and is never forced. When it is refused the answer says why and how to recover: branch-moved means someone pushed first (PullHostedRepository, then push again); protected-branch and workflows-permission mean GitHub rules block a direct push (open the repository with OpenRepository and use a pull request). Files that look like secrets are refused. Push after each preview the member keeps.",
  dependencies: SandboxDependencies,
  parameters: PushHostedRepositoryParameters,
  success: PushHostedRepositoryOutput,
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Push hosted repository")
  .annotate(InvocationStatus, { invoking: "Pushing the changes", invoked: "Pushed the changes" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, true);

export const HostedRepositoryToolkit = Toolkit.make(
  ListHostedRepositories,
  CreateHostedRepository,
  CloneHostedRepository,
  PullHostedRepository,
  PushHostedRepository,
);
