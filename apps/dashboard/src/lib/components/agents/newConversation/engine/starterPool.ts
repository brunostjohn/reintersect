import type { Starter, StarterEntities } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";

const withCoding = Option.liftPredicate((entities: StarterEntities) => entities.codingEnabled);

export const STARTER_POOL: ReadonlyArray<Starter> = [
  {
    key: "discuss.catch-up-circle",
    title: m.agents_starter_catch_up_title(),
    category: "discuss",
    entityFilled: true,
    text: (entities, pick) =>
      pipe(
        pick(Array.filter(entities.circles, (circle) => circle.hasUnread)),
        Option.orElse(() => pick(entities.circles)),
        Option.map((circle) => m.agents_starter_catch_up_prompt({ circleName: circle.name })),
      ),
  },
  {
    key: "discuss.summarize-post",
    title: m.agents_starter_summarize_thread_title(),
    category: "discuss",
    entityFilled: true,
    text: (entities, pick) =>
      Option.map(pick(entities.unreadPosts), (post) =>
        m.agents_starter_summarize_thread_prompt({ postTitle: post.title }),
      ),
  },
  {
    key: "discuss.reply-draft",
    title: m.agents_starter_draft_reply_title(),
    category: "discuss",
    entityFilled: true,
    text: (entities, pick) =>
      pipe(
        pick(entities.unreadPosts),
        Option.orElse(() => pick(entities.recentPosts)),
        Option.map((post) => m.agents_starter_draft_reply_prompt({ postTitle: post.title })),
      ),
  },
  {
    key: "discuss.just-reading",
    title: m.agents_starter_pick_up_reading_title(),
    category: "discuss",
    entityFilled: false,
    text: () => Option.some(m.agents_starter_pick_up_reading_prompt()),
  },
  {
    key: "decide.decision-to-tasks",
    title: m.agents_starter_decision_to_tasks_title(),
    category: "decide",
    entityFilled: true,
    text: (entities, pick) =>
      Option.map(pick(entities.actionOwnerDecisions), (decision) =>
        m.agents_starter_decision_to_tasks_prompt({ decisionTitle: decision.title }),
      ),
  },
  {
    key: "decide.my-action-items",
    title: m.agents_starter_action_items_title(),
    category: "decide",
    entityFilled: false,
    text: (entities) =>
      Option.as(Array.head(entities.actionOwnerDecisions), m.agents_starter_action_items_prompt()),
  },
  {
    key: "do.repo-tests",
    title: m.agents_starter_repo_tests_title(),
    category: "do",
    entityFilled: true,
    text: (entities, pick) =>
      pipe(
        withCoding(entities),
        Option.flatMap((coding) => pick(coding.repositories)),
        Option.map((repository) =>
          m.agents_starter_repo_tests_prompt({ repository: repository.fullName }),
        ),
      ),
  },
  {
    key: "do.pr-reviews",
    title: m.agents_starter_pr_reviews_title(),
    category: "do",
    entityFilled: true,
    text: (entities, pick) =>
      pipe(
        withCoding(entities),
        Option.flatMap((coding) => pick(coding.openPullRequests)),
        Option.map((pullRequest) =>
          m.agents_starter_pr_reviews_prompt({
            number: pullRequest.number,
            repository: pullRequest.fullName,
          }),
        ),
      ),
  },
  {
    key: "do.repo-explore",
    title: m.agents_starter_repo_explore_title(),
    category: "do",
    entityFilled: true,
    text: (entities, pick) =>
      pipe(
        withCoding(entities),
        Option.flatMap((coding) =>
          pick(Array.filter(coding.repositories, (repository) => !repository.openedBefore)),
        ),
        Option.map((repository) =>
          m.agents_starter_repo_explore_prompt({ repository: repository.fullName }),
        ),
      ),
  },
  {
    key: "generic.weekly-status",
    title: m.agents_starter_weekly_status_title(),
    category: "generic",
    entityFilled: false,
    text: () => Option.some(m.agents_starter_weekly_status_prompt()),
  },
  {
    key: "generic.search-recent",
    title: m.agents_starter_search_recent_title(),
    category: "generic",
    entityFilled: true,
    text: (entities, pick) =>
      Option.map(pick(entities.recentSearches), (query) =>
        m.agents_starter_search_recent_prompt({ query }),
      ),
  },
  {
    key: "discuss.unanswered",
    title: m.agents_starter_unanswered_title(),
    category: "discuss",
    entityFilled: false,
    text: () => Option.some(m.agents_starter_unanswered_prompt()),
  },
  {
    key: "decide.decisions-without-followup",
    title: m.agents_starter_decisions_without_followup_title(),
    category: "decide",
    entityFilled: false,
    text: () => Option.some(m.agents_starter_decisions_without_followup_prompt()),
  },
];
