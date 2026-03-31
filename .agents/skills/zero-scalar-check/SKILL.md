---
name: zero-scalar-check
description: Audit Zero queries for correct scalar subquery usage. Use when reviewing queries, adding new whereExists/exists calls, or optimizing query performance. Checks that { scalar: true } is used where appropriate and not used where it would be incorrect.
version: 1.0.0
---

# Zero Scalar Subquery Audit

This skill audits Zero queries to ensure `{ scalar: true }` is used correctly on `whereExists` and `exists` calls.

## What Are Scalar Subqueries?

Scalar subqueries are a Zero performance optimization. Instead of a join at query time, Zero pre-resolves the subquery and rewrites it as a simple equality check. Add `{ scalar: true }` to `whereExists` or `exists` calls when the subquery is guaranteed to return **at most one row**.

## When to Use This Skill

- Reviewing new or existing Zero queries
- Adding `whereExists` or `exists` calls to queries
- Optimizing query performance
- Auditing helpers in `apps/backend/src/zero/helpers/`
- Auditing queries in `apps/backend/src/queries/`

## Rules for Scalar Subqueries

### MUST use `{ scalar: true }` when:

1. **Filtering by primary key (`id`):**
   ```typescript
   .whereExists("member", (q) => q.where("id", "=", memberId), { scalar: true })
   ```

2. **Using helpers that constrain by unique fields:**
   ```typescript
   // isMember constrains by id = ctx.memberId (unique)
   .whereExists("member", isMember(ctx), { scalar: true })
   
   // isUser constrains by id = ctx.userId (unique)
   .whereExists("user", isUser(ctx), { scalar: true })
   
   // isTeamMember constrains by memberId (unique per team)
   .whereExists("teamMembers", isTeamMember(ctx), { scalar: true })
   ```

3. **Filtering by unique field combinations:**
   ```typescript
   // slug + orgId is unique for teams
   .whereExists("team", bySlug(ctx, slug), { scalar: true })
   
   // userId + orgId is unique for members
   .whereExists("member", isActiveMemberByUserId(ctx), { scalar: true })
   ```

4. **One-to-one relationships:**
   ```typescript
   // A comment has exactly one post
   .whereExists("post", inAccessibleTeam(ctx), { scalar: true })
   
   // A post has exactly one team
   .whereExists("team", hasAccess(ctx), { scalar: true })
   ```

### MUST NOT use `{ scalar: true }` when:

1. **Low-level helpers without unique constraints:**
   ```typescript
   // hasName only checks firstName/lastName != null - many users match
   .whereExists("user", hasName)  // NO scalar
   
   // isActive only checks deactivated = false - many members match
   .whereExists("member", isActive)  // NO scalar
   ```

2. **ILIKE/pattern searches:**
   ```typescript
   // Search can match multiple rows
   .whereExists("user", (q) => q.where("email", "ILIKE", `%${search}%`))  // NO scalar
   ```

3. **Inside `.related()` callbacks iterating over multiple rows:**
   ```typescript
   .related("teamMembers", (q) =>
     q.whereExists("member", (mq) => mq.where("deactivated", "=", false))  // NO scalar - iterating
   )
   ```

4. **Many-to-many relationships without pinning an ID:**
   ```typescript
   // A team can have many members
   .whereExists("teamMembers", (q) => q.where("disabled", "=", false))  // NO scalar
   ```

## Audit Workflow

### Step 1: Find all whereExists/exists calls

Search the target files for `whereExists` and `exists` calls:

```bash
rg "whereExists|\.exists\(" apps/backend/src/zero/helpers apps/backend/src/queries --type ts
```

### Step 2: For each call, determine if scalar is appropriate

Ask these questions:

1. **Does the subquery filter by a unique field?**
   - Primary key (`id`)
   - Unique combination (`slug + orgId`, `userId + orgId`)
   - If YES and subquery returns at most one row -> use `{ scalar: true }`

2. **Is this a one-to-one relationship?**
   - Post -> Team (a post has one team)
   - Comment -> Post (a comment has one post)
   - Member -> User (a member has one user)
   - If YES -> use `{ scalar: true }`

3. **Is this inside a `.related()` callback?**
   - If iterating over unknown rows -> NO scalar

4. **Does the helper use only non-unique constraints?**
   - `hasName`: firstName/lastName != null
   - `isActive`: deactivated = false
   - These can match multiple rows -> NO scalar

### Step 3: Create a report

For each file, list:
- Line number
- The `whereExists`/`exists` call
- Whether `{ scalar: true }` is present
- Whether it SHOULD be present
- Recommendation (add/remove/keep)

### Step 4: Apply fixes

For calls that need `{ scalar: true }` added:
```typescript
// Before
.whereExists("member", isMember(ctx))

// After
.whereExists("member", isMember(ctx), { scalar: true })
```

## Helper Reference

### Helpers that ALWAYS qualify for scalar (when used with whereExists):

| Helper | Why |
|--------|-----|
| `isMember(ctx)` | Constrains by `id = ctx.memberId` |
| `isUser(ctx)` | Constrains by `id = ctx.userId` |
| `isTeamMember(ctx)` | Constrains by `memberId = ctx.memberId` |
| `isAdminOrOwner(ctx)` | Constrains by `id = ctx.memberId` |
| `isActiveMemberByUserId(ctx)` | Constrains by `userId + orgId` (unique) |
| `hasAccess(ctx)` | Uses `isTeamMember` internally |
| `bySlug(ctx, slug)` | Constrains by `slug + orgId` (unique) |
| `inAccessibleTeam(ctx)` | Uses `hasAccess` internally |
| `inAccessiblePost(ctx)` | Uses `inAccessibleTeam` internally |

### Helpers that NEVER qualify for scalar:

| Helper | Why |
|--------|-----|
| `hasName` | Only checks `firstName/lastName != null` |
| `isActive` | Only checks `deactivated = false` |
| `postReactions` | Used with `.related()`, not `whereExists` |
| `commentReactions` | Used with `.related()`, not `whereExists` |

### Helpers where it depends on usage:

| Helper | Scalar when... |
|--------|---------------|
| `myPostSub(ctx)` | The internal `whereExists` uses scalar, but `myPostSub` itself is for `.related()` |
| `myCommentSub(ctx)` | Same as above |

## Example Audit Output

```
## apps/backend/src/zero/helpers/teamMember.ts

| Line | Call | Has scalar? | Should have? | Action |
|------|------|-------------|--------------|--------|
| 31 | `.whereExists("member", isMember(ctx), { scalar: true })` | YES | YES | Keep |
| 57 | `.whereExists("member", isActiveMemberByUserId(ctx))` | NO | YES | Add scalar |

## apps/backend/src/queries/people.ts

| Line | Call | Has scalar? | Should have? | Action |
|------|------|-------------|--------------|--------|
| 33 | `.whereExists("fromMember", isActive)` | NO | NO | Keep (isActive has no unique constraint) |
| 109 | `.whereExists("user", isUser(ctx), { scalar: true })` | YES | YES | Keep |
```

## Common Mistakes

1. **Forgetting scalar on helpers that use unique constraints:**
   ```typescript
   // WRONG
   .whereExists("member", isMember(ctx))
   
   // CORRECT
   .whereExists("member", isMember(ctx), { scalar: true })
   ```

2. **Adding scalar to low-level helpers:**
   ```typescript
   // WRONG - isActive doesn't constrain by unique field
   .whereExists("member", isActive, { scalar: true })
   
   // CORRECT
   .whereExists("member", isActive)
   ```

3. **Adding scalar inside `.related()` iteration:**
   ```typescript
   // WRONG - we're iterating over multiple team members
   .related("teamMembers", (q) =>
     q.whereExists("member", (mq) => mq.where("deactivated", "=", false), { scalar: true })
   )
   
   // CORRECT
   .related("teamMembers", (q) =>
     q.whereExists("member", (mq) => mq.where("deactivated", "=", false))
   )
   ```
