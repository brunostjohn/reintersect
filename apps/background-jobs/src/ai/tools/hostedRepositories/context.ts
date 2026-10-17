import type { HostedRepositoryTurnValue } from "./types";
import { Context } from "effect";

export class HostedRepositoryTurn extends Context.Tag(
  "@reintersect/background-jobs/HostedRepositoryTurn",
)<HostedRepositoryTurn, HostedRepositoryTurnValue>() {}
