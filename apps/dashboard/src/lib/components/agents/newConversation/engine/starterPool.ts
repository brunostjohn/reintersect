import type { Starter, StarterEntities } from "./types.ts";
import { Array, Option, pipe } from "effect";

const withCoding = Option.liftPredicate((entities: StarterEntities) => entities.codingEnabled);

export const STARTER_POOL: ReadonlyArray<Starter> = [
  {
    key: "discuss.catch-up-circle",
    title: "Catch up",
    category: "discuss",
    entityFilled: true,
    text: (entities, pick) =>
      pipe(
        pick(Array.filter(entities.circles, (circle) => circle.hasUnread)),
        Option.orElse(() => pick(entities.circles)),
        Option.map((circle) => `Catch me up on what happened in ${circle.name} this week`),
      ),
  },
  {
    key: "discuss.summarize-post",
    title: "Summarize a thread",
    category: "discuss",
    entityFilled: true,
    text: (entities, pick) =>
      Option.map(pick(entities.unreadPosts), (post) => `Summarize the replies on "${post.title}"`),
  },
  {
    key: "discuss.reply-draft",
    title: "Draft a reply",
    category: "discuss",
    entityFilled: true,
    text: (entities, pick) =>
      pipe(
        pick(entities.unreadPosts),
        Option.orElse(() => pick(entities.recentPosts)),
        Option.map((post) => `Draft a reply to "${post.title}" that answers the open questions`),
      ),
  },
  {
    key: "discuss.just-reading",
    title: "Pick up my reading",
    category: "discuss",
    entityFilled: false,
    text: () =>
      Option.some("What was I just reading? Summarize it and list anything I should respond to"),
  },
  {
    key: "decide.decision-to-tasks",
    title: "Turn a decision into tasks",
    category: "decide",
    entityFilled: true,
    text: (entities, pick) =>
      Option.map(
        pick(entities.actionOwnerDecisions),
        (decision) => `Turn the decision "${decision.title}" into a task list with owners`,
      ),
  },
  {
    key: "decide.my-action-items",
    title: "My action items",
    category: "decide",
    entityFilled: false,
    text: (entities) =>
      Option.as(
        Array.head(entities.actionOwnerDecisions),
        "List the action items I own across recent decisions and what is blocking each",
      ),
  },
  {
    key: "do.repo-tests",
    title: "Run the tests",
    category: "do",
    entityFilled: true,
    text: (entities, pick) =>
      pipe(
        withCoding(entities),
        Option.flatMap((coding) => pick(coding.repositories)),
        Option.map(
          (repository) =>
            `Open ${repository.fullName} and run the test suite, then fix anything failing`,
        ),
      ),
  },
  {
    key: "do.pr-reviews",
    title: "Address PR reviews",
    category: "do",
    entityFilled: true,
    text: (entities, pick) =>
      pipe(
        withCoding(entities),
        Option.flatMap((coding) => pick(coding.openPullRequests)),
        Option.map(
          (pullRequest) =>
            `Check the reviews on PR #${pullRequest.number} in ${pullRequest.fullName} and address them`,
        ),
      ),
  },
  {
    key: "do.repo-explore",
    title: "Explore a repo",
    category: "do",
    entityFilled: true,
    text: (entities, pick) =>
      pipe(
        withCoding(entities),
        Option.flatMap((coding) =>
          pick(Array.filter(coding.repositories, (repository) => !repository.openedBefore)),
        ),
        Option.map((repository) => `Open ${repository.fullName} and explain how it is organised`),
      ),
  },
  {
    key: "generic.weekly-status",
    title: "Weekly status",
    category: "generic",
    entityFilled: false,
    text: () => Option.some("Write a status update from my posts and replies this week"),
  },
  {
    key: "generic.search-recent",
    title: "Dig into a search",
    category: "generic",
    entityFilled: true,
    text: (entities, pick) =>
      Option.map(
        pick(entities.recentSearches),
        (query) => `Find everything about "${query}" and summarize where it stands`,
      ),
  },
  {
    key: "discuss.unanswered",
    title: "Find unanswered questions",
    category: "discuss",
    entityFilled: false,
    text: () => Option.some("Find posts in my circles with unanswered questions"),
  },
  {
    key: "decide.decisions-without-followup",
    title: "Decisions without follow-up",
    category: "decide",
    entityFilled: false,
    text: () => Option.some("Find decisions I own with no follow-up in the last two weeks"),
  },
];
