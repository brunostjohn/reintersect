---
title: "Waitlist Retool handoff"
description: "Ready-to-paste instructions for building the Waitlist app that lets people in, manages invite codes, and approves email domains."
---

# Retool agent handoff: Waitlist

Build an internal Retool app named **Waitlist**. Build one app per environment: **Waitlist (Staging)** on the `Remote Backend Functions (Staging)` resource and **Waitlist (Prod)** on the `Remote Backend Functions (Prod)` resource. The two apps are identical apart from the resource. Show the environment name in the app header at all times.

The backend is implemented in Reintersect's worker. Use only the 11 RPCs below. Do not access the database directly, do not use any other resource, and do not reimplement access rules in the app.

**Prerequisite.** The worker deploy for the environment must have registered these 11 functions before you build. If any of them is missing from the resource (for example a call fails with "ListWaitlist is not a function"), stop and report that the database migration and the worker deployment come first. Do not stub, mock, or work around a missing function.

**Confirm dialogs state consequences.** Every confirm dialog says what will happen in plain words, never just "Are you sure?". For example: "Revoking stops new sign-ups with this code; people already let in keep access." The exact text for each action is given below.

## What the app is for

Anyone can create a Reintersect account. Creating a workspace needs **workspace access**. A person has it when the team lets them in from this app, when they redeem an invite code, when their email domain is approved, or when they arrive through a Connect invite. Typing their name during onboarding puts a person with no team to join on the waitlist. Letting someone in approves their email for good: they can create a workspace (and later ones) without a code. It never creates a workspace for them, and joining someone else's workspace never needs access.

Every workspace also has its own referral code that works for 3 other teams. People in that workspace can't use it themselves. This app can see those codes and raise their limit.

## Layout

Three tabs: **Waitlist**, **Invite codes**, **Approved domains**. Each tab has its own Refresh button and handles loading, empty, error, and populated states. Disable a button while its request is in flight so a double click can't send it twice. Refresh the affected table after every successful action; never update rows optimistically.

### Waitlist tab

Controls above the table:

1. A segmented filter **Waiting** (default), **Approved**, **All**. It maps to `status`: `waiting`, `approved`, `all`.
2. A search box sent as `search`. Debounce it (about 300 ms).
3. A **Let someone in** button that opens the form described below.
4. A **Let in selected** button, enabled when one or more waiting rows are selected.

Reset pagination whenever the filter or search changes.

Table columns, one row per `ListWaitlist` item:

| Column | Source and display |
| --- | --- |
| Name | `name`. Show "No name yet" when null (they signed up on the website and haven't created an account). |
| Email | `email`. |
| Account | "Yes" or "No" from `hasAccount`. |
| Joined | `createdAt` as a date. Under it, small text "Website", "App" or "Retool" from `source` (`landing`, `app` or `retool`). |
| Place in line | Only with the **Waiting** filter and an empty search. Waiting results come oldest first, so the place is (page index times page size) plus the row's position on the page, starting at 1. Hide the column otherwise. |
| Status | "Waiting" or "Approved" from `accepted`. When approved, add `acceptedAt` as a date. |
| Approved via | Label for `approvedVia`: `retool` "Retool", `invite_code` "Invite code", `referral` "Referral", `connect` "Connect", `email_domain` "Approved domain", `open_signup` "Waitlist off", `grandfathered` "Existing owner", `legacy` "Earlier waitlist". For `retool`, add "by" and `approvedBy`. Empty while waiting. |
| Code | `code`, the invite or referral code they redeemed, in a monospace font. Empty when none. |
| You're in sent | `youreInSentAt` as a date, or "Not sent". |
| Workspaces | One line per entry of `workspaces` (each `{ id, name, slug, role }`): the name followed by the role, for example "Acme (owner)", with the slug as secondary text. Every membership is listed, so someone who only joined another team's workspace shows it with a member role. "None" when empty. |

Row actions:

- **Let in** (waiting rows only). Opens a modal with the person's email and name and a checkbox **Send the "You're in" email**, checked by default. Confirm text: "Let `email` in? They can create a workspace right away." plus, when the box is checked, "We'll email them a sign-in link." and, when unchecked, "They won't get an email, so tell them yourself." Calls `LetSomeoneIn` with `email` and `sendEmail`. Do not send `name` from this action; the row keeps its name.
- **Resend "You're in"** (approved rows only; label it **Send "You're in"** when `youreInSentAt` is null). Confirm text: "Send the You're in email to `email`? They get a fresh sign-in link." Calls `SendYoureInEmail`.
- **Revoke access** (approved rows only). Confirm text: "Revoke access for `email`? They won't be able to create a new workspace without an invite code. Workspaces they already created or joined are not affected." Calls `RevokeAccess`.

Bulk action: **Let in selected** works on selected waiting rows. It opens one modal with the same checkbox (default checked) and the confirm text "Let `n` people in? Each can create a workspace right away." plus the same email sentence as above. There is no bulk RPC: call `LetSomeoneIn` once per selected email, one after another. Show progress ("4 of 12"), then a summary such as "10 let in, 2 failed" that lists each failed email with the error `message`. Refresh the table when it finishes.

### Let someone in form

Opened from the Waitlist tab. Use it to approve someone before or after they sign up.

| Field | Rule |
| --- | --- |
| Email | Required. Check that it looks like an email before sending. |
| Name | Optional. Omit `name` from the request when empty; never send an empty string. |
| Send the "You're in" email | Checkbox, checked by default. Sent as `sendEmail`. |

No confirm dialog: submitting the form is the intent. Calls `LetSomeoneIn`. On success show "`email` can create a workspace now." and, when the email was requested, "The You're in email is on its way." If the email was already on the waitlist, the same person is approved in place and keeps their joined date.

### Invite codes tab

Controls above the table:

1. A segmented filter **Admin** (default), **Referral**, **All**. It maps to `kind`: `admin`, `referral`, `all`.
2. A toggle **Include inactive**, off by default, sent as `includeInactive`.
3. A search box sent as `search`. Debounce it and reset pagination on change.
4. A **Create code** button that opens the form described below.

Table columns, one row per `ListInviteCodes` item:

| Column | Source and display |
| --- | --- |
| Code | `code` in a monospace font. |
| Link | A **Copy link** button that copies `link` to the clipboard and shows "Link copied". |
| Kind | "Admin" or "Referral" from `kind`. |
| Workspace | Referral codes only: `workspace.name` with `workspace.slug` as secondary text. Empty for admin codes. |
| Uses | "`useCount` of `maxUses`" when `maxUses` is a number; "`useCount` used, unlimited" when `maxUses` is null. |
| Expires | `expiresAt` as a date, or "Never". |
| Status | Derived in this order: "Revoked" when `revokedAt` is set; "Expired" when `expiresAt` is in the past; "Used up" when `maxUses` is a number and `useCount` is at least `maxUses`; otherwise "Active". |
| Note | `note`. |
| Created by | `createdBy`. Show "Workspace referral" for referral codes, whose `createdBy` is null. |
| Used by | A count that expands to a nested list of `usedBy` entries: `name` (or the email when null), `email`, and `at` as a date. |

Row actions:

- **Edit** opens a form prefilled from the row with the same **Uses** and **Expires** controls as Create, plus **Note** for admin codes. It works for referral codes too, for example to raise a workspace's referral limit from 3 to 10, but a referral code can't carry a note, so hide **Note** for them. Send only the fields that changed. Calls `UpdateInviteCode`.
- **Revoke** (hidden when already revoked). Confirm text: "Revoke `code`? Revoking stops new sign-ups with this code; people already let in keep access. This can't be undone." Calls `RevokeInviteCode`.

### Create code form

| Field | Rule |
| --- | --- |
| Custom code | Optional. Leave empty to generate one. Letters and digits only, 4 to 32 characters; case doesn't matter. Omit `code` when empty. |
| Uses | A choice of **One-time** (default, `maxUses: 1`), **Number of uses** (a whole number from 1 up, sent as `maxUses`), or **Unlimited** (`maxUses: null`). |
| Expires | Optional date. Send the end of the chosen day in the operator's time zone as an ISO 8601 string in `expiresAt`, or `null` (or omit it) for no expiry. |
| Note | Optional, for the team ("Launch event", "Design partner"). Omit when empty. |

No confirm dialog. Calls `CreateInviteCode`. On success, keep the form's panel open and show the new `code` and its `link`, each with a copy button, and the line "Anyone with this link can create a workspace while the code has uses left." Map `code_taken` to "That code is already taken" and `invalid_code` to "Use 4 to 32 letters or digits" under the Custom code field.

### Approved domains tab

A table from `ListApprovedDomains` (not paginated) with columns Domain, On the waitlist (`waitingCount`, people with this domain still waiting), Note, Created by (`createdBy`), Created (`createdAt` as a date).

An **Approve domain** form above the table:

| Field | Rule |
| --- | --- |
| Domain | Required, like `acme.com`. |
| Note | Optional. Omit when empty. |

Confirm text: "Approve `domain`? Anyone with an @`domain` email can create a workspace without a code." Calls `ApproveDomain`. Map `public_domain` to "Public email domains like gmail.com can't be approved", `invalid_domain` to "Enter a domain like acme.com", and `already_approved` to "`domain` is already approved".

Approving a domain does not email anyone or change waitlist rows. People with that domain can create a workspace the next time they try, and creating one records their approval as "Approved domain". To email them, use **Let in** on the Waitlist tab.

Row action **Remove**. Confirm text: "Remove `domain`? People with this domain who haven't created a workspace will need an invite code. Workspaces already created are not affected, and people who already created one or were let in one by one keep access." Calls `RemoveApprovedDomain`.

## RPC transport

Each function accepts **one required JSON argument called `request`**. Bind an object to it, not a JSON string. The examples below show the full arguments object.

Requests are strict: an unknown field is rejected. Send only the documented fields and omit an optional field instead of sending `null`, except where `null` is documented (`maxUses` and `expiresAt`).

Successful responses are `{ "success": true, "data": ... }`. Expected failures are `{ "success": false, "error": { "code": "...", "message": "..." } }`. Handle transport failures separately. Never interpret an error envelope as success. The codes named in each section below are the ones the app maps to field errors or special states. Every RPC can also answer `invalid_request` (the `message` names the offending fields), `unauthenticated` (no Retool caller email for a change), `not_found` (no such entry, code, or domain), or `unavailable` (an unexpected worker failure); show their `message` as a safe operational error.

Changes require the authenticated Retool caller's email in RPC context. The backend reads it from that context and stores it as `approvedBy` or `createdBy`. Never add `approvedBy`, `createdBy`, `actor`, or any user identity to a request.

Lists paginate with an opaque cursor: pass the returned `nextCursor` as `after` for the next page. `nextCursor` is null on the last page. `limit` is 1 to 100 and defaults to 50. Keep a stack of cursors so Previous works. Timestamps are ISO 8601 strings, and null means not set.

### 1. ListWaitlist

```json
{ "request": { "status": "waiting", "search": "acme", "limit": 50 } }
```

Optional `status` (`waiting` by default, `approved`, `all`), `search`, `after`, `limit`.

`data`: `{ items, nextCursor }`. Each item has `id`, `email`, `name`, `source` (`landing`, `app` or `retool`), `hasAccount`, `createdAt`, `accepted`, `acceptedAt`, `approvedVia`, `approvedBy`, `code`, `youreInSentAt`, and `workspaces` (`[{ id, name, slug, role }]`, every workspace the person belongs to, with their member role). Waiting results come oldest first; that order is the place in line.

### 2. LetSomeoneIn

```json
{ "request": { "email": "ana@acme.com", "name": "Ana Ruiz", "sendEmail": true } }
```

`email` is required; `name` and `sendEmail` (default `true`) are optional.

Creates the waitlist entry if the email has none, or approves the existing one in place. The person is approved with `approvedVia: "retool"` and `approvedBy` set to the caller, the change is posted to the team's waitlist stream in Reintersect, and the You're in email is queued when `sendEmail` is true.

`data`: the person's waitlist row after the change. Refresh the list rather than merging it into the table.

### 3. SendYoureInEmail

```json
{ "request": { "email": "ana@acme.com" } }
```

`data`: `{ "queued": true }`. The email is queued, not yet sent. `youreInSentAt` changes once the worker sends it, so a refresh right away may still show the old value.

Error `not_approved`: the person isn't approved. Show "`email` isn't approved yet. Let them in first."

### 4. RevokeAccess

```json
{ "request": { "email": "ana@acme.com" } }
```

`data`: the person's waitlist row with `accepted: false` and the approval fields cleared. Existing workspaces and memberships are untouched. A person whose email domain is approved can still create a workspace through the domain.

### 5. ListInviteCodes

```json
{ "request": { "kind": "admin", "includeInactive": false, "search": "launch", "limit": 50 } }
```

Optional `kind` (`admin` by default, `referral`, `all`), `includeInactive`, `search`, `after`, `limit`.

`data`: `{ items, nextCursor }`. Each item has `id`, `code`, `link`, `kind` (`admin` or `referral`), `workspace` (`{ id, name, slug }`, referral codes only), `maxUses` (null means unlimited), `useCount`, `expiresAt`, `revokedAt`, `note`, `createdBy`, `createdAt`, and `usedBy` (`[{ email, name, at }]`).

### 6. CreateInviteCode

A one-time generated code:

```json
{ "request": {} }
```

A custom code with 50 uses, an expiry, and a note:

```json
{
  "request": {
    "code": "LAUNCH2026",
    "maxUses": 50,
    "expiresAt": "2026-11-30T23:59:59.000Z",
    "note": "Launch event"
  }
}
```

An unlimited code:

```json
{ "request": { "maxUses": null } }
```

All fields are optional. `maxUses` defaults to 1. A generated code is 8 characters without look-alike characters (no 0, O, 1, I, or L). A custom code is uppercased and stripped of anything other than letters and digits, so `launch-2026` becomes `LAUNCH2026`. Codes created here are admin codes; referral codes are created automatically, one per workspace.

`data`: the new code, including `code` and `link`.

Errors: `code_taken` (another code already uses that value) and `invalid_code` (fewer than 4 or more than 32 letters and digits after cleanup).

### 7. UpdateInviteCode

```json
{ "request": { "id": "code-id", "maxUses": 10 } }
```

`id` is required. Optional `maxUses` (a number, or `null` for unlimited), `expiresAt` (an ISO 8601 string, or `null` for no expiry), and `note`. Send only the fields that change.

`data`: the updated code.

Error `referral_note_not_allowed`: a note was sent for a referral code. Referral codes are shown to their workspace, so they never carry a note.

### 8. RevokeInviteCode

```json
{ "request": { "id": "code-id" } }
```

`data`: the code with `revokedAt` set. A revoked code is rejected as not found when someone enters it. People it already let in keep access. There is no way to undo a revoke; create a new code instead.

### 9. ListApprovedDomains

```json
{ "request": {} }
```

`data`: an array of `{ id, domain, note, createdBy, createdAt, waitingCount }`.

### 10. ApproveDomain

```json
{ "request": { "domain": "acme.com", "note": "Design partner" } }
```

`domain` is required; `note` is optional.

`data`: the approved domain.

Errors: `public_domain` (a free email provider such as gmail.com), `invalid_domain` (not a domain), and `already_approved`.

### 11. RemoveApprovedDomain

```json
{ "request": { "id": "domain-id" } }
```

`data`: `{ "removed": true }`.

## Operation rules

- Statuses come from the backend. Don't infer a person's access from anything but `accepted`; an approved domain or a Connect invite can also grant access without changing the row, until the person creates a workspace and the backend records it ("Approved domain" or "Connect").
- Each change in this app (let in, You're in sent) is posted by the backend to the waitlist stream in Reintersect, one thread per person. The app adds no product analytics of its own.
- Use the existing Retool resource permissions. Do not place RPC tokens or other credentials in the app.
- Keep keyboard access and clear labels. Use monospace for codes and links.

## Acceptance checks

Verify through the real resource on **Staging**, using email addresses you control (for example `+` aliases of your own address):

1. Waiting list loads oldest first with place in line; Next and Previous pages work; search narrows the list and hides place in line; Approved and All filters load.
2. Let in one waiting person with the email box unchecked: the row moves to Approved with "Retool by" your email and "Not sent".
3. Send You're in to that person: the call returns queued, and after a refresh `youreInSentAt` is set.
4. Revoke access for that person: the confirm states the consequence and the row returns to Waiting.
5. Let in two selected rows in bulk: progress and the summary appear.
6. Let someone in with a new email and a name: the row appears as Approved.
7. Create a one-time generated code, copy its link, and see the code and link panel. Create a custom code, then create it again to see "That code is already taken".
8. Edit a code's uses and expiry; switch to Referral and see each code's workspace; raise one referral code's uses.
9. Revoke a code with the confirm, then find it with Include inactive on.
10. Approve a throwaway domain such as `example.com`, see `public_domain` for `gmail.com` and `already_approved` for a repeat, then remove `example.com` with the confirm.

On **Prod**, check only that the three tabs load. Do not let anyone in, revoke, or approve a domain as a smoke test.
