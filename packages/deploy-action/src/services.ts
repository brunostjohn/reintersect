import type { ActionToolkitShape, IssueCommentsShape, ReintersectCliShape } from "./types";
import { Context } from "effect";

export class ActionToolkit extends Context.Tag("@reintersect/deploy-action/ActionToolkit")<
  ActionToolkit,
  ActionToolkitShape
>() {}

export class IssueComments extends Context.Tag("@reintersect/deploy-action/IssueComments")<
  IssueComments,
  IssueCommentsShape
>() {}

export class ReintersectCli extends Context.Tag("@reintersect/deploy-action/ReintersectCli")<
  ReintersectCli,
  ReintersectCliShape
>() {}
