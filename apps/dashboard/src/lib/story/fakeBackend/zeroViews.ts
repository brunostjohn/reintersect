import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ArchiveMessage } from "$lib/components/chatArchive/archiveGrouping";
import type { FlowWorld } from "./world.svelte";
import { Array, Option, Predicate } from "effect";
import { COMPLETE } from "$lib/components/agents/storyZero";

const TOP_LEVEL_KINDS = ["message", "threadParent"];

const REPLY_KINDS = ["threadReply", "broadcast"];

const field = (args: unknown, name: string) =>
  Predicate.isRecord(args) ? (args[name] as unknown) : undefined;

const text = (args: unknown, name: string) => {
  const value = field(args, name);

  return typeof value === "string" ? value : "";
};

const view = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const circleTeamId = (world: FlowWorld, args: unknown) =>
  world.slack.circleBySlug(text(args, "circleSlug")).pipe(Option.map((circle) => circle.id));

const archiveChannels = (world: FlowWorld, args: unknown) =>
  Option.match(circleTeamId(world, args), {
    onNone: () => [],
    onSome: (teamId) =>
      Array.filter(
        world.slack.channels,
        (channel) =>
          channel.decision !== "skip" &&
          channel.messagesImported > 0 &&
          Option.contains(world.slack.teamIdForChannel(channel), teamId),
      ),
  });

const archiveMessages = (world: FlowWorld, args: unknown): ReadonlyArray<ArchiveMessage> => {
  const channels = archiveChannels(world, args);
  const teamId = Option.getOrElse(circleTeamId(world, args), () => "");
  const wanted = field(args, "sourceChannelIds");
  const selected = Array.isArray(wanted) && wanted.length > 0 ? wanted : undefined;

  return Array.filterMap(world.slack.archive, (message) =>
    Array.some(channels, (channel) => channel.sourceChannelId === message.sourceChannelId) &&
    (selected === undefined || selected.includes(message.sourceChannelId))
      ? Option.some({ ...message, teamId })
      : Option.none(),
  );
};

const topLevel = (world: FlowWorld, args: unknown) =>
  Array.filter(archiveMessages(world, args), (message) => TOP_LEVEL_KINDS.includes(message.kind));

const warned = new Set<string>();

const unknownQuery = (queryName: string | undefined) => {
  const name = queryName ?? "unnamed";

  if (!warned.has(name)) {
    warned.add(name);
    // biome-ignore lint/suspicious/noConsole: surfaces queries the story backend does not fake yet
    console.debug("[story backend] no fake Zero view for", name);
  }

  return view(undefined);
};

const archiveStamp = (world: FlowWorld) =>
  [
    ...Array.map(
      world.slack.channels,
      (channel) =>
        `${channel.id}:${channel.messagesImported}:${channel.groupId}:${channel.decision}`,
    ),
    ...Array.map(world.slack.groups, (group) => `${group.id}:${group.confirmed}:${group.teamId}`),
    ...Array.map(world.slack.circles, (circle) => circle.id),
  ].join("|");

const MEMOIZED = ["chatArchive.", "circles."];

const viewFor = (world: FlowWorld) => (queryName: string | undefined, args: unknown) => {
  const { slack, onboarding } = world;

  switch (queryName) {
    case "chatImports.current":
      return view(slack.current ?? undefined);
    case "chatImports.people":
      return view(slack.visiblePeople);
    case "chatArchive.circleChannels":
      return view(archiveChannels(world, args));
    case "chatArchive.feed":
      return view(topLevel(world, args));
    case "chatArchive.messageById":
      return view(
        Array.findFirst(
          archiveMessages(world, args),
          (message) => message.id === text(args, "id"),
        ).pipe(Option.getOrUndefined),
      );
    case "chatArchive.thread":
      return view(
        Array.filter(
          archiveMessages(world, args),
          (message) =>
            REPLY_KINDS.includes(message.kind) &&
            message.sourceThreadId === text(args, "sourceThreadId"),
        ),
      );
    case "chatArchive.firstAtOrAfter":
      return view(
        Array.findFirst(
          topLevel(world, args),
          (message) => message.createdAt >= Number(field(args, "createdAt") ?? 0),
        ).pipe(Option.getOrUndefined),
      );
    case "circles.myCircles":
      return view(Array.map(slack.circles, (team) => ({ teamId: team.id, team })));
    case "circles.thisCircle":
      return view(Option.getOrUndefined(slack.circleBySlug(text(args, "circleSlug"))));
    case "orgs.current":
      return view(onboarding.orgRow);
    case "integrations.workspaceIntegrations":
      return view(onboarding.workspaceIntegrationRows);
    case "integrations.integrationConnections":
    case "teamBookmarks.forCircle":
    case "customEmoji.workspace":
      return view([]);
    case "ai.modelProviders":
      return view(onboarding.modelProviders);
    case "orgs.subscriptions":
      return view({ status: "active" });
    default:
      return unknownQuery(queryName);
  }
};

export const zeroViewFor = (world: FlowWorld) => {
  const cache = new Map<string, { readonly stamp: string; readonly view: StoryZeroView }>();
  const resolve = viewFor(world);

  return (queryName: string | undefined, args: unknown) => {
    if (!MEMOIZED.some((prefix) => queryName?.startsWith(prefix))) return resolve(queryName, args);

    const key = `${queryName}:${JSON.stringify(args)}`;
    const stamp = archiveStamp(world);
    const hit = cache.get(key);

    if (hit?.stamp === stamp) return hit.view;

    const next = resolve(queryName, args);

    cache.set(key, { stamp, view: next });

    return next;
  };
};
