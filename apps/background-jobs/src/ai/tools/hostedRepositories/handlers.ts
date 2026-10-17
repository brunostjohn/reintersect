import type { Toolkit } from "@effect/ai";
import { Effect } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";
import { cloneHostedRepository, pullHostedRepository, pushHostedRepository } from "./checkout";
import { createHostedRepository } from "./create";
import { listHostedRepositories } from "./list";
import { withHostedRefusals } from "./refusals";
import { HostedRepositoryToolkit } from "./tools";

export const HostedRepositoryToolkitLive = HostedRepositoryToolkit.toLayer(
  Effect.succeed({
    ListHostedRepositories: (request) => withSafeToolFailure(listHostedRepositories(request)),
    CreateHostedRepository: (request) =>
      withSafeToolFailure(withHostedRefusals(createHostedRepository(request))),
    CloneHostedRepository: (request) =>
      withSafeToolFailure(withHostedRefusals(cloneHostedRepository(request))),
    PullHostedRepository: (request) =>
      withSafeToolFailure(withHostedRefusals(pullHostedRepository(request))),
    PushHostedRepository: (request) =>
      withSafeToolFailure(withHostedRefusals(pushHostedRepository(request))),
  } satisfies Toolkit.HandlersFrom<(typeof HostedRepositoryToolkit)["tools"]>),
);
