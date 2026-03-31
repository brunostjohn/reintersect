---
name: zero-mutations
description: Zero mutation patterns for the Reintersect codebase. Use when creating, modifying, or debugging Zero client and server mutations with defineEffectMutator and defineServerEffectMutator.
version: 1.0.0
---

# Zero Mutations

This skill covers patterns for creating Zero mutations in the Reintersect backend. Mutations follow a two-tier architecture (client + server) for offline-first sync.

## Quick Reference

| Pattern | File Location | Purpose |
|---------|--------------|---------|
| Client mutations | `apps/backend/src/mutations/client/*.ts` | Optimistic updates, run on client |
| Server mutations | `apps/backend/src/mutations/server/*.ts` | Validation, side effects, services |
| `defineEffectMutator` | Client mutations | Wrap Effect generators for client |
| `defineServerEffectMutator` | Server mutations | Wrap Effect generators for server |
| `TransactionService` | Both | Access to Zero transaction |

## Two-Tier Architecture

Zero uses a two-tier mutation system:

1. **Client mutations** — Run immediately on the client for optimistic updates. Must be deterministic and side-effect free (no external services).

2. **Server mutations** — Run on the server after client mutation. Can access services (Meilisearch, Posthog, S3, etc.), perform validation, and schedule background jobs.

**Key principle:** Server mutations typically call the client mutation's `.effect` method to reuse the core logic, then add server-specific side effects.

## Client Mutation Pattern

```typescript
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";
import { AlreadyExistsException } from "@/zero/effect/errors";

export const teamClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      name: Schema.String,
      slug: Schema.String,
      emoji: Schema.String,
      id: Schema.String,
      teamMemberId: Schema.String,
    }),
    Effect.fn("team.create.client")(function* ({
      args: { name, slug, emoji, id: teamId, teamMemberId },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;

      // Check for existing entity
      const existingTeam = yield* tx
        .run(builder.team.where("slug", "=", slug).where("orgId", "=", orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (existingTeam.pipe(Option.isSome)) {
        return yield* Effect.fail(
          new AlreadyExistsException({
            message: "Team with this slug already exists",
            entityName: "team",
          }),
        );
      }

      // Insert the entity
      yield* tx.mutate.team.insert({
        id: teamId,
        name,
        slug,
        emoji,
        orgId,
      });

      // Insert related entities
      yield* tx.mutate.teamMember.insert({
        id: teamMemberId,
        teamId,
        memberId,
        role: "Owner",
        disabled: false,
        subscribed: true,
        createdAt: new Date().getTime(),
        updatedAt: new Date().getTime(),
      });
    }),
  ),

  delete: defineEffectMutator(
    Schema.Struct({
      slug: Schema.String,
    }),
    Effect.fn("team.delete.client")(function* ({ args: { slug }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      // Verify ownership/permission
      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", memberId)
                .where("disabled", "=", false)
                .where("role", "IN", ["Owner", "Admin"]),
            )
            .where("slug", "=", slug)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.team.delete({
        id: team.id,
      });
    }),
  ),
};
```

### Client Mutation Rules

1. **Use `Effect.fn` with naming convention:** `"entity.action.client"`
2. **Access transaction via `TransactionService`**
3. **Use `tx.run()` for queries, `tx.mutate.*` for mutations**
4. **Use `Option.fromNullable` for nullable results**
5. **NO external services** — only Zero transaction operations
6. **NO background jobs** — those belong in server mutations
7. **IDs come from args** — client generates IDs, server validates them

## Server Mutation Pattern

```typescript
import { BackgroundJobs, CreateTeamDeleteKey } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { MeilisearchService, PosthogService, S3Service } from "@reintersect/effect/services";
import { assertCuid } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { teamClientMutators } from "@/mutations/client/team";
import { builder } from "@/zero/builder";
import { InvalidArgumentException } from "@/zero/effect/errors";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const teamServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      id: Schema.String,
      teamMemberId: Schema.String,
      slug: Schema.String,
      name: Schema.String,
      emoji: Schema.String,
    }),
    Effect.fn("team.create.server")(function* ({
      args: { id, teamMemberId, slug, name, emoji },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const meilisearch = yield* MeilisearchService;
      const posthog = yield* PosthogService;
      const { getFile } = yield* S3Service;

      // 1. Validate IDs
      yield* assertCuid(id);
      yield* assertCuid(teamMemberId);

      // 2. Validate business rules
      yield* assert(isAlphanumeric(slug), "Invalid slug").pipe(
        Effect.mapError(
          () => new InvalidArgumentException({ message: "Invalid slug", argumentName: "slug" }),
        ),
      );

      // 3. Call client mutation
      yield* teamClientMutators.create.effect({
        args: { id, teamMemberId, slug, name, emoji },
        ctx,
      });

      // 4. Fetch created entity for side effects
      const createdTeam = yield* tx
        .run(builder.team.where("slug", "=", slug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      // 5. External service calls
      const task = yield* meilisearch.circles.addDocument({
        id: createdTeam.id,
        name: createdTeam.name,
        emoji: createdTeam.emoji,
        slug: createdTeam.slug,
        orgId: createdTeam.orgId,
        image: createdTeam.image ? yield* getFile({ key: createdTeam.image }) : undefined,
      });

      yield* Effect.log(task, "Added team to MeiliSearch");

      // 6. Analytics
      yield* posthog.capture({
        distinctId: ctx.userId,
        event: "team_created",
        groups: {
          company: ctx.orgId,
          team: slug,
        },
      });
    }),
  ),

  delete: defineServerEffectMutator(
    Schema.Struct({
      slug: Schema.String,
    }),
    Effect.fn("team.delete.server")(function* ({ args: { slug }, ctx }) {
      const tx = yield* TransactionService;
      const meilisearch = yield* MeilisearchService;
      const posthog = yield* PosthogService;
      const schedule = yield* BackgroundJobs;

      yield* Effect.annotateCurrentSpan({ slug });

      // Fetch entity before deletion for side effects
      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", ctx.memberId)
                .where("disabled", "=", false)
                .where("role", "IN", ["Owner", "Admin"]),
            )
            .where("slug", "=", slug)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      // Call client mutation
      yield* teamClientMutators.delete.effect({ args: { slug }, ctx });

      // Schedule background job
      yield* schedule("remove-notifications", {
        payload: { deleteKey: CreateTeamDeleteKey(team.id) },
        idempotencyKey: team.id,
      });

      // External service cleanup
      const task = yield* meilisearch.circles.deleteDocument(team.id);
      yield* Effect.log(task, "Deleted team from MeiliSearch");

      // Analytics
      yield* posthog.capture({
        distinctId: ctx.userId,
        event: "team_deleted",
      });
    }),
  ),
};
```

### Server Mutation Rules

1. **Use `Effect.fn` with naming convention:** `"entity.action.server"`
2. **Validate IDs first:** Use `assertCuid(id)` from `@reintersect/effect/utils`
3. **Validate business rules:** Use custom validators, then map errors
4. **Call client mutation:** `yield* clientMutators.action.effect({ args, ctx })`
5. **Use services:** Meilisearch, Posthog, S3, BackgroundJobs, etc.
6. **Schedule background jobs:** For async work like notifications
7. **Add observability:** `Effect.annotateCurrentSpan()`, `Effect.log()`

## TransactionService API

```typescript
const tx = yield* TransactionService;

// Run a query
const result = yield* tx.run(builder.entity.where("id", "=", id).one());

// Insert
yield* tx.mutate.entity.insert({ id, field: value });

// Update
yield* tx.mutate.entity.update({ id, field: newValue });

// Delete
yield* tx.mutate.entity.delete({ id });
```

## Common Errors

Import from `@/zero/effect/errors`:

```typescript
import {
  AlreadyExistsException,
  InvalidArgumentException,
  NotAllowedException,
  NoActionsOnYourselfException,
  InternalServerError,
} from "@/zero/effect/errors";

// Usage
yield* Effect.fail(
  new InvalidArgumentException({
    message: "Invalid slug format",
    argumentName: "slug",
  }),
);

yield* Effect.fail(
  new AlreadyExistsException({
    message: "Team with this slug already exists",
    entityName: "team",
  }),
);

yield* Effect.fail(
  new NotAllowedException({
    message: "Only admins can perform this action",
  }),
);
```

## Registering Mutations

### Client Mutations

Add to `apps/backend/src/mutations/client/index.ts`:

```typescript
import { defineMutators } from "@reintersect/database/zero";
import { myClientMutators } from "@/mutations/client/myEntity";

const __clientMutators = {
  // ... existing mutators
  myEntity: myClientMutators,
};

export const clientMutators = defineMutators(__clientMutators);
```

### Server Mutations

Add to `apps/backend/src/mutations/server/index.ts`:

```typescript
import { defineMutators } from "@reintersect/database/zero";
import { clientMutators } from "@/mutations/client";
import { myServerMutators } from "@/mutations/server/myEntity";

const __serverOverrides = {
  // ... existing mutators
  myEntity: myServerMutators,
};

export const serverMutators = defineMutators(clientMutators, __serverOverrides);
```

## Complete Example: Post Mutations

### Client (`mutations/client/post.ts`)

```typescript
import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Option, Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineEffectMutator } from "@/zero/effect/client";

export const postClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      title: Schema.Any,
      content: Schema.Any,
      teamSlug: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("post.create.client")(function* ({
      args: { title, content, teamSlug, id },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      // Verify team access
      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", memberId)
                .where("disabled", "=", false)
                .whereExists("member", (q) =>
                  q.where("deactivated", "=", false),
                ),
            )
            .where("slug", "=", teamSlug)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPost.insert({
        id,
        title,
        content,
        teamId: team.id,
        authorId: memberId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        commentCount: 0,
      });
    }),
  ),

  delete: defineEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      teamSlug: Schema.String,
    }),
    Effect.fn("post.delete.client")(function* ({
      args: { postId, teamSlug },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", (q) =>
              q.where("memberId", "=", memberId).where("disabled", "=", false),
            )
            .where("slug", "=", teamSlug)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      // Verify ownership
      yield* tx
        .run(
          builder.teamMessageBoardPost
            .where("id", "=", postId)
            .where("teamId", "=", team.id)
            .where("authorId", "=", memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPost.delete({ id: postId });
    }),
  ),
};
```

### Server (`mutations/server/post.ts`)

```typescript
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs, CreatePostDeleteKey } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { MeilisearchService, PosthogService } from "@reintersect/effect/services";
import { assertCuid } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { postClientMutators } from "@/mutations/client/post";
import { builder } from "@/zero/builder";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { isActiveTeamMemberBySession } from "@/zero/helpers";

export const postServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      title: Schema.Any,
      content: Schema.Any,
      teamSlug: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("post.create.server")(function* ({
      args: { title, content, teamSlug, id },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;
      const schedule = yield* BackgroundJobs;

      // Validate ID
      yield* assertCuid(id);

      // Call client mutation
      yield* postClientMutators.create.effect({
        args: { title, content, teamSlug, id },
        ctx: { memberId, userId, orgId },
      });

      // Get team for side effects
      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", isActiveTeamMemberBySession({ memberId, userId, orgId }))
            .where("slug", "=", teamSlug)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      // Auto-subscribe author
      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession({ memberId, userId, orgId })(builder.teamMember)
            .where("teamId", "=", team.id)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
        id: createId(),
        postId: id,
        teamMemberId: teamMember.id,
        receiveNotifications: true,
      });

      // Analytics
      yield* posthog.capture({
        distinctId: userId,
        event: "message_board_post_created",
        groups: { company: orgId, team: teamSlug, postId: id },
      });

      // Schedule AI summary generation
      yield* schedule("create-ai-summary-and-notify", {
        payload: { teamId: team.id, postId: id, userId, orgId },
        idempotencyKey: id,
      });
    }),
  ),

  delete: defineServerEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      teamSlug: Schema.String,
    }),
    Effect.fn("post.delete.server")(function* ({
      args: { postId, teamSlug },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;
      const meilisearch = yield* MeilisearchService;
      const schedule = yield* BackgroundJobs;

      // Call client mutation
      yield* postClientMutators.delete.effect({
        args: { postId, teamSlug },
        ctx: { memberId, userId, orgId },
      });

      // Schedule notification cleanup
      yield* schedule("remove-notifications", {
        payload: { deleteKey: CreatePostDeleteKey(postId) },
        idempotencyKey: postId,
      });

      // Remove from search index
      const task = yield* meilisearch.posts.deleteDocument(postId);
      yield* Effect.log(task, "Deleted post from MeiliSearch");

      // Analytics
      yield* posthog.capture({
        distinctId: userId,
        event: "message_board_post_deleted",
        groups: { company: orgId, team: teamSlug, postId },
      });
    }),
  ),
};
```

## Anti-Patterns

```typescript
// WRONG - External services in client mutation
Effect.fn("entity.create.client")(function* ({ args, ctx }) {
  const posthog = yield* PosthogService; // NO! Client mutations can't use services
  yield* posthog.capture({ ... });
});

// WRONG - Not validating IDs in server mutation
Effect.fn("entity.create.server")(function* ({ args: { id }, ctx }) {
  yield* clientMutators.create.effect({ args: { id }, ctx }); // Missing assertCuid(id)
});

// WRONG - Not calling client mutation from server
Effect.fn("entity.create.server")(function* ({ args, ctx }) {
  const tx = yield* TransactionService;
  yield* tx.mutate.entity.insert({ ... }); // Should call clientMutators.create.effect
});

// WRONG - Using Effect.runPromise inside mutation
Effect.fn("entity.create.client")(function* ({ args, ctx }) {
  const result = await Effect.runPromise(someEffect); // NEVER do this
});

// CORRECT - Proper server mutation structure
Effect.fn("entity.create.server")(function* ({ args: { id, ...rest }, ctx }) {
  // 1. Validate
  yield* assertCuid(id);
  
  // 2. Call client mutation
  yield* clientMutators.create.effect({ args: { id, ...rest }, ctx });
  
  // 3. Side effects (services, jobs, analytics)
  yield* schedule("background-job", { payload: { ... } });
  yield* posthog.capture({ ... });
});
```

## Testing Mutations

Tests use PGlite (in-memory PostgreSQL) and mock layers:

```typescript
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { createServerTestLayer, runMutator } from "@/__test__";

describe("team.create", () => {
  it.effect(
    "should validate id",
    Effect.fn(function* () {
      const result = yield* runMutator(
        teamServerMutators.create,
        { id: "invalid", slug: "test", name: "Test", emoji: "🎉", teamMemberId: "xxx" },
        { memberId: "xxx", userId: "xxx", orgId: "xxx" },
      ).pipe(Effect.exit);

      expect(result).toStrictEqual(Exit.fail(expect.any(InvalidArgumentException)));
    }),
    Effect.provide(createServerTestLayer({ seed: true })),
  );
});
```
