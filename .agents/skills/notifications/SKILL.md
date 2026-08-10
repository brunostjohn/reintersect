---
name: notifications
description: In-app notification creation, persistence, and digest patterns for Reintersect. Use when creating, modifying, or debugging notification definitions, recipients, digest windows, or durable notification rows.
version: 1.0.0
---

# Notifications Skill

This skill covers notification creation in Reintersect, featuring digested (batched), durable
undigested (immediate), and explicitly ephemeral undigested patterns.

## Scope boundary

This skill owns notification definitions, recipient selection, durable rows, explicit ephemeral
delivery, Redis foreground delivery, digests, read/delete keys, and the notification-creation
failure boundary.

For browser subscriptions, VAPID, Web Push payloads and delivery, service-worker display and
clicks, visible-notification dismissal, push settings, logout cleanup, or Zero wake-up, also read
the `web-push` skill. Keep that transport contract there instead of duplicating it in this already
large notification-definition guide.

## Architecture Overview

```
apps/background-jobs/src/
├── notificationsList.ts         # Registry of all notifications
├── notificationHandler.ts       # Stream/sink consumer for notifications
│
├── notifications/               # Notification implementations
│   ├── index.ts                 # Re-exports
│   ├── utils.ts                 # Delete key utilities
│   ├── newPost.ts               # Undigested example
│   ├── addedToCircle.ts         # Undigested example
│   ├── postReply.ts             # Digested example
│   └── postSubReply.ts          # Digested example
│
├── lib/notifications/           # Notification infrastructure
│   ├── createNotification.ts    # Main factory (routes to digested/undigested)
│   ├── createUndigestedNotification.ts
│   ├── createDigestedNotification.ts
│   ├── types.ts                 # TypeScript interfaces
│   └── util.ts                  # createNotifications helper
│
└── exports/services/
    └── notifications.ts         # Notifications service for backend
```

## Notification Types

### Undigested (Immediate)

Sent immediately when triggered. Use for one-time, standalone events.

```typescript
// apps/background-jobs/src/notifications/addedToCircle.ts
import { Effect, Schema } from "effect";
import { createNotification } from "@/lib/notifications";
import { CreateNotificationDeleteKeys } from "./utils";

export const AddedToCircleNotification = createNotification({
  id: "added-to-circle",
  payload: Schema.Struct({
    teamId: Schema.String,
    memberId: Schema.String,
  }),
  // Who should receive this notification?
  membersToNotify: Effect.fn("addedToCircle.membersToNotify")(
    function* ({ memberId }, { actorId }) {
      // Don't notify the actor (person who added them)
      if (memberId === actorId) return [];
      return [memberId];
    },
  ),
  // What's the notification content?
  create: Effect.fn("addedToCircle.create")(
    function* ({ teamId, memberId }, { actorId }) {
      const db = yield* PrismaService;
      
      const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });
      const addedBy = yield* db.member.findUniqueOrThrow({
        where: { id: actorId },
        include: { user: true },
      });
      
      return {
        subject: `${addedBy.user.firstName} added you to ${team.name}.`,
        body: `You've been added to the circle ${team.name}.`,
        tags: ["circles"],
        deleteKeys: [
          CreateNotificationDeleteKeys.team(teamId),
          CreateNotificationDeleteKeys.teamMember(teamId, memberId),
        ],
        redirectUrl: `${appUrl}/circles/${team.slug}`,
      };
    },
  ),
});
```

### Ephemeral undigested alerts

Set `ephemeral: true` only when the product explicitly wants the immediate Redis stream and Web
Push alert without a durable home-feed row:

```ts
export const NewDirectMessageNotification = createNotification({
  id: "new-direct-message",
  ephemeral: true,
  payload: Schema.Struct({ messageId: Schema.String }),
  membersToNotify,
  create,
});
```

The ordinary notification queue, schema-shaped delivery envelope, recipient resolution, and retry
boundary remain in use. The undigested runner skips `Notification` persistence and fans the
ephemeral envelope directly to the recipient stream and Web Push, then finishes. Ephemeral
definitions cannot be digested and do not appear in the home feed, archive, unread count, or Zero
notification queries.

Use a stable domain ID for the ephemeral envelope so browser tags collapse any transient overlap.
Return it as `ephemeralId`; the undigested runner treats a missing ID as a configuration defect
rather than generating a retry-dependent random ID. Ephemeral envelopes carry
`data.ephemeral: true` so browser click and badge behavior never assumes a durable row exists.
Resolve authorized candidate recipients in `membersToNotify`, then use
`filterEphemeralRecipients` for presence or other last-moment checks after content creation and
immediately before fanout. A filter failure must fail open when silently losing the alert would be
worse than an extra notification. Do not create a parallel queue or browser-only event format.

### Digested (Batched)

Collects multiple events over a time window, then sends a summarized notification.

```typescript
// apps/background-jobs/src/notifications/postReply.ts
import { Duration, Effect, Schema } from "effect";
import { createNotification } from "@/lib/notifications";

export const PostReplyNotification = createNotification({
  id: "new-post-reply",
  payload: Schema.Struct({
    replyId: Schema.String,
  }),
  // Digest configuration
  digest: Duration.minutes(5),
  // Who should receive this notification?
  membersToNotify: Effect.fn("postReply.membersToNotify")(
    function* ({ replyId }, { actorId }) {
      const db = yield* PrismaService;
      
      // Get post subscribers who want notifications
      const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
        where: {
          post: { comments: { some: { id: replyId } } },
          receiveNotifications: true,
          teamMember: { member: { id: { not: actorId } } },
        },
        select: { teamMember: { select: { memberId: true } } },
      });
      
      return subscribers.map((s) => s.teamMember.memberId);
    },
  ),
  // Group key for batching (all replies to same post are grouped)
  extractGroupId: Effect.fn("postReply.extractGroupId")(
    function* ({ replyId }) {
      const db = yield* PrismaService;
      const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: replyId },
        select: { postId: true },
      });
      return reply.postId;
    },
  ),
  // Unique ID for deduplication
  extractId: Effect.fn("postReply.extractId")(
    function* ({ replyId }) {
      return replyId;
    },
  ),
  // Content for FIRST notification (sent immediately)
  createFirst: Effect.fn("postReply.createFirst")(
    function* ({ replyId }) {
      const db = yield* PrismaService;
      const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: replyId },
        include: {
          author: { include: { member: { include: { user: true } } } },
          post: { include: { team: true } },
        },
      });
      
      const author = reply.author.member.user;
      
      return {
        subject: `${author.firstName} replied to "${reply.post.title}".`,
        body: reply.content.substring(0, 200),
        tags: ["circles", "posts", "replies"],
        deleteKeys: [
          CreateNotificationDeleteKeys.post(reply.postId),
          CreateNotificationDeleteKeys.reply(replyId),
        ],
        redirectUrl: `${appUrl}/circles/${reply.post.team.slug}/conversation/${reply.postId}`,
      };
    },
  ),
  // Content for SUMMARIZED notification (after digest window)
  createDigested: Effect.fn("postReply.createDigested")(
    function* ({ replyId }, eventIds) {
      const db = yield* PrismaService;
      
      // Get all replies in the digest
      const replies = yield* db.teamMessageBoardPostComment.findMany({
        where: { id: { in: eventIds } },
        include: {
          author: { include: { member: { include: { user: true } } } },
          post: { include: { team: true } },
        },
        orderBy: { createdAt: "asc" },
      });
      
      // Generate AI summary of all replies
      const summary = yield* generateRepliesSummary(replies);
      
      // Build heading (e.g., "Alice, Bob, and 3 others")
      const authors = [...new Set(replies.map((r) => r.author.member.user.firstName))];
      const heading = formatAuthors(authors);
      
      return {
        subject: `${heading} replied to "${replies[0].post.title}".`,
        body: summary,
        tags: ["circles", "posts", "replies"],
        deleteKeys: [
          CreateNotificationDeleteKeys.post(replies[0].postId),
          ...eventIds.map((id) => CreateNotificationDeleteKeys.reply(id)),
        ],
        redirectUrl: `${appUrl}/circles/${replies[0].post.team.slug}/conversation/${replies[0].postId}`,
      };
    },
  ),
  // Optional: Filter recipients for digested notification
  filterDigestedRecipient: Effect.fn("postReply.filterDigestedRecipient")(
    function* (memberId, { replyId }) {
      const db = yield* PrismaService;
      // Check if member is still subscribed
      const subscription = yield* db.teamMessageBoardPostSubscriber.findFirst({
        where: {
          post: { comments: { some: { id: replyId } } },
          teamMember: { memberId },
          receiveNotifications: true,
        },
      });
      return !!subscription;
    },
  ),
});
```

## Digest Flow

```
Event 1 arrives
    │
    ▼
Is there an active digest? ───No───► Send "first" notification
    │                                 Create Redis digest key
    │                                 Schedule digest job
    │
   Yes
    │
    ▼
Store event ID in Redis list
(no immediate notification)
    │
    │
    ▼ (after digest window expires)
    │
Digest job runs:
  1. Retrieve all event IDs from Redis
  2. Call createDigested() with all IDs
  3. Filter recipients with filterDigestedRecipient()
  4. Send summarized notification
  5. Clean up Redis keys
```

The first notification is the primary delivery guarantee. If scheduling the delayed digest job
fails, keep the first notification and release the digest claim so a later event can start a new
window.

The delayed worker must retain the event list and claim until the digested notification is created
successfully. This lets BullMQ retries process the same event IDs after transient failures. Clean up
immediately only when the list is empty or the recipient is intentionally filtered out.

## Registering Notifications

Add new notifications to `apps/background-jobs/src/notificationsList.ts`:

```typescript
import {
  AddedToCircleNotification,
  NewPostNotification,
  PostReplyNotification,
  PostSubReplyNotification,
  MyNewNotification,  // Add import
} from "./notifications";

export const notifications = [
  AddedToCircleNotification,
  NewPostNotification,
  PostReplyNotification,
  PostSubReplyNotification,
  MyNewNotification,  // Add to array
] as const;

export type Notifications = (typeof notifications)[number];
export type NotificationIds = Notifications["id"];
```

## Triggering Notifications (from Backend)

Use the `Notifications` service in server mutators:

```typescript
// apps/backend/src/mutations/server/comment.ts
import { Notifications } from "@reintersect/background-jobs";

export const commentServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({ id, postId, content, repliesToId }),
    Effect.fn("comment.create.server")(function* ({ args, ctx }) {
      const notify = yield* Notifications;
      const { memberId } = ctx;
      
      // Create the comment first
      const tx = yield* TransactionService;
      yield* tx.mutate.comment.insert({ /* ... */ });
      
      // Trigger appropriate notification
      if (args.repliesToId) {
        yield* notify("new-post-subreply", {
          payload: { replyId: args.id, repliesToId: args.repliesToId },
          actorId: memberId,
          idempotencyKey: args.id,
        });
      } else {
        yield* notify("new-post-reply", {
          payload: { replyId: args.id },
          actorId: memberId,
          idempotencyKey: args.id,
        });
      }
    }),
  ),
};
```

## Delete Keys

Delete keys enable cascade deletion when parent entities are removed.

### Available Delete Key Types

```typescript
// apps/background-jobs/src/notifications/utils.ts
export const CreateNotificationDeleteKeys = {
  team: (teamId: string) => `team::${teamId}`,
  teamMember: (teamId: string, memberId: string) => `team::${teamId}::member::${memberId}`,
  post: (postId: string) => `post::${postId}`,
  reply: (replyId: string) => `reply::${replyId}`,
};
```

### Usage in Notifications

```typescript
return {
  subject: "...",
  body: "...",
  deleteKeys: [
    CreateNotificationDeleteKeys.post(postId),      // Delete when post is deleted
    CreateNotificationDeleteKeys.reply(replyId),    // Delete when reply is deleted
  ],
};
```

### Removing Notifications by Delete Key

```typescript
// In a server mutator when deleting a post
import { BackgroundJobs } from "@reintersect/background-jobs";

yield* schedule("remove-notifications", {
  payload: { deleteKey: `post::${postId}` },
  idempotencyKey: postId,
});
```

## Notification Content Schema

```typescript
interface NotificationContent {
  subject?: string;           // Notification title
  body: string;               // Main content
  avatar?: string;            // Avatar URL
  tags: string[];             // Categorization tags
  deleteKeys: string[];       // Cascade deletion keys
  redirectUrl?: string;       // Click destination
  primaryActionLabel?: string;
  primaryActionUrl?: string;
  secondaryActionLabel?: string;
  secondaryActionUrl?: string;
  data?: Record<string, unknown>;  // Custom metadata
}
```

## Fallback In-App Real-Time Delivery

This Redis/WebSocket stream is the in-app fallback delivery path, not standards-based Web Push.
Clients with a synchronized Push subscription ignore its display events (the service worker owns
display; an actively focused dashboard is silent and relies on live unread UI). ToDesktop and
browsers without synchronized Push use it for visible delivery. Read the `web-push` skill before
changing when web clients retain or stop this stream.

Notifications are pushed to connected clients via Redis pub/sub:

The published transport envelope keeps the notification fields flat and adds `organizationId`.
Derive `organizationId` from the recipient member when delivering; do not duplicate it on the
persisted notification row. During rollout, readers accept a missing `organizationId` from older
workers, while older clients ignore the additive field from updated workers.

```
Backend creates notification
         │
         ▼
┌─────────────────────────┐
│ 1. INSERT into Postgres │
│ 2. PUBLISH to Redis     │
│    channel: reintersect │
│    ::notifications::    │
│    {memberId}           │
└─────────────────────────┘
         │
         ▼
Dashboard WebSocket listener
receives notification in real-time
```

## Database Schema

```prisma
model Notification {
  id                String     @id @default(cuid())
  memberId          String
  subject           String?
  body              String
  avatar            String?
  redirectUrl       String?
  notificationType  String
  data              Json
  
  isRead            Boolean    @default(false)
  isArchived        Boolean    @default(false)
  isSnoozed         Boolean    @default(false)
  snoozedUntil      DateTime?
  
  tags              String[]
  deleteKeys        String[]   @default([])
  
  createdAt         DateTime   @default(now())
  readAt            DateTime?
  // ... more fields
}
```

## Subscription Settings

Users can control notifications at multiple levels:

### Circle Level (TeamMember)

```prisma
model TeamMember {
  subscribed Boolean @default(true)  // New posts in circle
}
```

### Post Level (PostSubscriber)

```prisma
model TeamMessageBoardPostSubscriber {
  receiveNotifications Boolean @default(true)  // Replies to post
}
```

### Comment Thread Level

```prisma
model TeamMessageBoardPostCommentThreadSubscriber {
  receiveNotifications Boolean @default(true)  // Sub-replies
}
```

## Naming Conventions

| Entity | Convention | Example |
|--------|------------|---------|
| Notification ID | `kebab-case` | `"new-post-reply"` |
| Notification export | `PascalCase` + `Notification` | `PostReplyNotification` |
| Effect span | `notificationId.methodName` | `"postReply.create"` |
| File name | `camelCase.ts` | `postReply.ts` |
| Delete key | `entity::id` | `"post::abc123"` |

## File Locations

| Purpose | Path |
|---------|------|
| Notification definitions | `apps/background-jobs/src/notifications/*.ts` |
| Notification factory | `apps/background-jobs/src/lib/notifications/createNotification.ts` |
| Digested factory | `apps/background-jobs/src/lib/notifications/createDigestedNotification.ts` |
| Undigested factory | `apps/background-jobs/src/lib/notifications/createUndigestedNotification.ts` |
| Notification registry | `apps/background-jobs/src/notificationsList.ts` |
| Notifications service | `apps/background-jobs/src/exports/services/notifications.ts` |
| Delete key utilities | `apps/background-jobs/src/notifications/utils.ts` |
| Database schema | `packages/database/prisma/notify.prisma` |
