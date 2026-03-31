---
description: Audit and fix scalar usage in a Zero query
agent: build
---

Audit the Zero query specified by the argument and fix any incorrect `{ scalar: true }` usage.

**Query to audit:** `$ARGUMENTS`

## Instructions

1. **Parse the query name:**
   - If format is `module.queryName` (e.g., `circles.myCircles`), find it in `apps/backend/src/queries/{module}.ts`
   - If format is a file path with query name (e.g., `apps/backend/src/queries/circles.ts:myCircles`), use that directly
   - If just a query name, search all query files in `apps/backend/src/queries/`

2. **Find and read the query definition**

3. **For each `whereExists` or `exists` call in the query, determine if `{ scalar: true }` should be used:**

   **MUST use `{ scalar: true }` when:**
   - Filtering by primary key (`id`): `.where("id", "=", someId)`
   - Using helpers that constrain by unique fields:
     - `isMember(ctx)` - constrains by `id = ctx.memberId`
     - `isUser(ctx)` - constrains by `id = ctx.userId`
     - `isTeamMember(ctx)` - constrains by `memberId` (unique per team)
     - `isAdminOrOwner(ctx)` - constrains by `id = ctx.memberId`
     - `isActiveMemberByUserId(ctx)` - constrains by `userId + orgId` (unique)
     - `hasAccess(ctx)` - uses `isTeamMember` internally
     - `bySlug(ctx, slug)` - constrains by `slug + orgId` (unique)
     - `inAccessibleTeam(ctx)` - uses `hasAccess` internally
     - `inAccessiblePost(ctx)` - uses `inAccessibleTeam` internally
   - One-to-one relationships (post->team, comment->post, member->user)

   **MUST NOT use `{ scalar: true }` when:**
   - Using low-level helpers without unique constraints:
     - `hasName` - only checks firstName/lastName != null
     - `isActive` - only checks deactivated = false
   - ILIKE/pattern searches (can match multiple rows)
   - Inside `.related()` callbacks iterating over multiple rows
   - Many-to-many relationships without pinning a unique ID

4. **Report findings** in this format:
   ```
   ## Query: {module}.{queryName}
   
   | Line | Call | Has scalar? | Should have? | Action |
   |------|------|-------------|--------------|--------|
   | ... | ... | ... | ... | ... |
   ```

5. **Apply fixes** - For each call that needs `{ scalar: true }` added or removed, make the edit.

6. **Verify** - After fixes, show the updated query code.
