# App copy catalog

Every user-visible string rendered by `apps/dashboard`, `packages/tiptap-svelte` and
`packages/ui` lives in this folder as ICU MessageFormat JSON. Paraglide compiles the files into
typed `m.<key>()` functions that components import from `@reintersect/copy/messages`. Nothing
here changes routing, locale detection, or the rendered English: the catalog is the single place
to read, audit and rewrite copy.

## Files and ownership

One JSON file per app area or per category of common phrase. The key prefix always equals the
file stem with `-` replaced by `_`, so a key tells you which file holds it.

| File | Holds |
| --- | --- |
| `calls.json` | Video calls: the call action, scheduling, invites, doorway, guest entry and lobby, call route pages |
| `calls-stage.json` | The live call stage: tiles, controls, notices, leave menu, Rewind and echo lines |
| `calls-away.json` | Stepping out of a call: the time picker, away tiles and coming back |
| `calls-catchup.json` | What a call caught while you were out: the catch-up card, the living row and asking someone to join |
| `calls-rsvp.json` | The guest RSVP page on the share app: the invite, the three answers, closed calls and its preview card |
| `calls-relationships.json` | What the circle knows about the people on the other side of a call: the scheduling line, the doorway lines, the guest card and the figure and consistency echoes |
| `calls-dm.json` | 1:1 calls in DMs: the ringing push and missed-call notification, the incoming-call sheet, the caller's ringing state, the DM call button and the DM call and recap pages |
| `calls-room.json` | Meetings in the room: the circle header's Record the room and Meeting menu, the room recorder (strip, living document, context notes, listening and degraded states), voice names and the grouped room tile |
| `calls-panel.json` | The call side panel: chat, people, context tabs |
| `calls-recap.json` | Call recaps, summaries, the calls block, timeline events and upcoming calls |
| `common-actions.json` | Save, Cancel, Delete, Close, Back, Next, Done, Retry, Copy, Edit, Skip |
| `common-status.json` | Loading…, Saving…, Saved, Copied, Uploading…, Connected, Pending, Failed |
| `common-feedback.json` | Generic toasts and error sentences |
| `common-counts.json` | Generic plurals: N members, N files, N results |
| `common-time.json` | Relative and absolute time labels |
| `common-forms.json` | Field labels and validation copy |
| `common-a11y.json` | Screen-reader-only and generic aria labels |
| `common-labels.json` | Section and entity nouns used across areas: Settings, Members, Circles, Untitled conversation |
| `mobile.json` | Native navigation and mobile-specific states |
| `auth`, `onboarding`, `sidebar`, `palette`, `home`, `circles`, `circles-apps`, `dms`, `composer`, `text-reactions`, `agents`, `agents-activity`, `agents-review`, `agents-errors`, `notifications`, `settings-user`, `settings-workspace`, `settings-agents`, `settings-circle`, `settings-imports`, `settings-calls`, `billing`, `connections`, `errors`, `pwa` | Dashboard feature areas |
| `editor`, `editor-references`, `mentions` | `packages/tiptap-svelte` |
| `editor-stories` | Story documents in `packages/tiptap-svelte`: the title placeholder and emoji button, the Now and History labels, the lock chip and tooltip naming who can see a private part, its audience popover and Show to everyone |
| `ui` | `packages/ui` |
| `notification-mute` | Muting a circle or a person: the duration choices, the typed time field, Mute and Unmute, and the muted-until line |
| `video` | Video upload, player, transcript and moment copy across the dashboard, `tiptap-svelte` and `ui` |
| `voice-memos` | Voice memos in chat and DMs: the composer recording bar, the memo player, summary, transcript and sheet, memo items with Do it, Also in links, and the Who's this? person picker |
| `chat-import` | The chat import shared by Slack and Discord: the Slack wizard, the Circles workbench, shared Slack channels, people, extras, export upload, the home card, failures and the settings entry |
| `chat-import-picker` | The Slack or Discord source picker in onboarding and Settings → Imports |
| `chat-import-discord-connect` | The Discord connect step: adding the bot, its scope list, and the DiscordChatExporter upload |
| `chat-import-discord-people` | The Discord people step: who may join through the link, and typed emails |
| `chat-import-announce` | The Discord announcement step (the bot's message, its preview and the send outcomes), the shared preview labels, the app name and tag both previews show, and the Slack reconnect line |
| `chat-import-join` | The Join with Discord page at `/auth/join/[token]` |
| `chat-archive` | The imported archive page, feed, circle entry and imported-post origin line for both providers |
| `connect-sidebar` | Connected circles: the External sidebar section, the circle header identity, the Connected chip and the read-only banner |
| `connect-authors` | External authors from a connected workspace or Slack channel: subtitles and origin labels |
| `connect-settings` | Circle settings Connections page: peer rows, the connect dialog, the read-only link and disconnect |
| `connect-composer` | Replying in a connected circle: the sharing notice, the Internal toggle and marker, Slack reactions and the agent memory note |
| `connect-viewer` | Read-only viewer of a connected circle, its Slack and Discord sign-in gate, and the conversion start page |
| `connect-join` | Public join page and Slack channel picker opened by the other party from a connect invite link |
| `connect-conversion` | Signing up from a connect invite: the sign-in line, the landing page that opens the connected circle and the one-time welcome banner |
| `connect-og` | Open Graph sharing images for the Connect viewer and invite links: card lines, state cards and image alt text |
| `connect-call-notify` | Notifications about calls in a connected circle: the call started by the other side and its summary being ready |
| `connect-calls` | Calls in a connected circle: the card for a call another workspace hosts, joining it, its summary, and names shown as name · workspace |
| `connect-slack` | Slack-only bot copy in a connected Slack channel: the Slack wording of the `/reintersect` replies, the pinned connect and disconnect notices, and the resolution reply (backend and worker) |
| `connect-discord` | Discord Connect: the bot's messages in a connected channel or forum (the pinned notice, the forum notice post, decision and call cards, the disconnected notice, the Discord-only `/reintersect` replies and command descriptions), the Discord path on the share-app join page, and the dashboard channel picker and its done page |
| `connect-chat` | The `/reintersect` command copy shared by Slack and Discord: help, status, the read-only link, disconnect and forget-me (backend only) |
| `connect-roster` | Channel rosters of a connected Slack channel or Discord server: the circle settings Members section, the count in the circle header card, and roster people in the mention picker |
| `connect-import` | Slack Connect channels from a Slack import: the reconnect banner on the new circle and the partner invite message posted into each shared channel (the dashboard previews it) |
| `public-links` | Public links in the dashboard: the Share publicly dialog (with the whole conversation or outcome only choice), the Public chip, the chat Share popover row and the personal and workspace Public links settings pages |
| `public-links-viewer` | Public link pages on the share app for conversations, decisions, chat messages, chat conversations and their outcomes, and chats: the masthead, chat steps, the conversation outcome and the moments between messages, embed card, Open Graph text, member pill and unavailable states |
| `public-links-steps` | One-line step titles frozen into public chat snapshots (backend only) |
| `passport` | The Passport at `/passport`: the story, its chapters and readout, the cover, the map with its controls and focus card, the loading and unavailable states, the settings sidebar entry and the import reveal line |
| `circle-chat` | Circle chat shell and stream: the circle sub-navigation, the topbar, chat rows, day separators, the unread divider, inline reply lines, conversation labels, switch tags, focus mode and status names |
| `circle-chat-shell` | Circle chat chrome: the circle sub-navigation in the sidebar, the topbar summary and the view page titles and placeholders |
| `circle-chat-stream` | The circle chat stream: message rows, day separators, the unread divider, inline reply lines, conversation anchors, call rows and focus mode |
| `circle-chat-pane` | The conversation pane and the Conversations view: the pane header, history, tabs, filters and search |
| `circle-chat-composer` | The circle chat composer: placeholder, send hints, the attachment tray, the reply chip and the long-text document card |
| `circle-chat-views` | Conversations, Board, Table and Files views and the conversation pane: tabs, filters, columns, empty states and the pane header |
| `circle-chat-machine` | What Reintersect adds to a circle chat: the loop strip, the Agreed nudge, proactive messages, call and run cards, and the correction menus and toasts |
| `circle-chat-settings` | Circle chat settings: the circle kind switch, status proposals and the circle notification mode |
| `circle-chat-notify` | Circle chat notifications (worker only): chat mentions, inline replies, Waiting on you and the loop digest |
| `circle-agent-notepad` | Reintersect's notepad and circle level: the circle settings General group (the Mentions, Low, Medium, High level control and its needs-a-subscription hint, and the circle's notes with See all and Show fewer), the workspace notes in Workspace settings, Agents, note editing and deleting, the About panel's routines and watches with Stop, and the Start a run action on a triage note. Mobile reuses these keys |
| `circle-agent-blocks` | Default titles for the blocks Reintersect builds into a visual reply (chart, key numbers, details, note, steps, links) when its reply doesn't name one (worker only) |
| `activity` | Activity and Home: the notification kinds behind Activity items (worker), the away brief's template sentences (worker), and the Activity and Home surfaces (dashboard) |
| `stories` | The `/stories` screen in the dashboard: the sidebar row and page title, the Timeline and List toggle, the Live and Dismissed filter, search, New story, the brief (its label and the sources popover), list rows and their menu, waiting faces, and the empty, no results and load failure states |
| `stories-timeline` | The `/stories` timeline in the dashboard: its label, the zoom control and Today, untitled rows, the row summary read to screen readers, the "+3" on clustered moments and their summary, the hover card's count of sources you can see, and the loading, empty, no results and load failure states |
| `stories-page` | The `/stories/[id]` screen in the dashboard: header actions (React, Share, the story menu), presence, the loop strip, the status line, story reactions, history lines, the unavailable and offline states, and the collab session lines |
| `stories-document` | Surfaces inside a story document in the dashboard: live blocks, message runs, the run bar (Undo, Try again), the typing context line and passage reactions |
| `notifications-lab` | The notifications lab stories (`notificationsLab/`): stacked notifications, reasons, tiers and the Home options under review |
| `dm-context` | The context panel beside a direct message: its toggle, section headings, promise due lines and actions, the pair memory note, and its empty and failed states |
| `dm-extras` | What sits in a direct message thread beyond the messages: Move to a circle (selection bar, dialog, request card, link row and the moved-message time tooltip), the Agreed card, promise chips and their due wording, and follow-up reminders. The promise chips and reminders also show in circle chat |
| `member-status` | Member statuses: availability (Online, Idle, Do not disturb, Appear offline) and its durations, the custom status editor and its suggestions, the status row in the account menu, the status tooltip and the Do not disturb call setting |
| `member-card` | The member hover card on names and avatars: presence, the displayed status, local time, and the Message or Edit profile button |
| `member-profile` | Per-workspace profile cards: the status bubble, links, shared contact rows, the Profile card section in Settings → Profile, and the Edit profile menu item |
| `circle-about` | A chat circle's About surfaces: the circle hover card (members, Join), the About panel (description, bookmarks, members, Connected to, its load failure) and the top bar's bookmark button |
| `people` | People at scale: person pins and their menu items, the sidebar's hidden-activity hint, the `/people/all` inbox (sections, row lines, search, selection and bulk actions), and the Person card for external people (rename, merge, forget voice, Met in, open waits and promises) with its Waiting on chip |

Adding a file means adding it to `pathPattern` in `../project.inlang/settings.json` as well. The
plugin merges every listed file; keys must be unique across the whole catalog because a
duplicate silently lets the last file win. The audit fails on duplicates.

## Key conventions

- `snake_case`, prefixed by the file stem, then the screen or surface, then the meaning:
  `settings_workspace_invites_description`, `common_actions_save`,
  `editor_slash_heading_1_description`.
- Never put the English text in the key. Keys stay stable when wording changes.
- Reuse a key only when the meaning is identical, not merely the English.
- Prefer a complete sentence over concatenated fragments. When markup splits a sentence
  (a link in the middle), use `_prefix`, `_link`, `_suffix` keys composed in Svelte.

## ICU examples

```json
{
  "common_actions_save": "Save",
  "agents_continue_with_noun": "Continue with {noun}",
  "common_counts_members": "{count, plural, one {{count} member} other {{count} members}}",
  "settings_agents_env_var_dialog_title": "{mode, select, edit {Edit environment variable} other {Add environment variable}}"
}
```

Rules that come from how the compiler behaves (verified in `../src/messages.test.ts` and the
probes recorded in the plan):

- Interpolate the count as `{count}` inside plural branches. `#` is unsupported and only warns.
- Do not use exact matches (`=0 {…}`): the compiled comparison is a string compare and never
  fires for numeric input. Branch in code with a second key when zero has special copy.
- A plain apostrophe is literal (`Couldn't`). Only an apostrophe directly before `{` or `}` needs
  doubling (`It''s {name}`), and literal braces are written `'{'` `'}'`.
- Keep the visible characters exactly: `…` not `...`, a real non-breaking space instead of
  `&nbsp;`, `&` instead of `&amp;`. Values are never HTML.
- Empty values are allowed (the PWA description is empty today).

## Compile

`pnpm codegen` at the repo root runs `@reintersect/copy#codegen` together with the other
generators. Every Vite consumer also runs `copyVitePlugin()` from `@reintersect/copy/vite`, so
`vite dev`, `vite build`, Vitest and Storybook regenerate `src/paraglide` on start and on every
message change. The output is gitignored; run `pnpm codegen` once on a fresh clone before
`svelte-check`.

## Audit

`pnpm lint:copy` at the repo root scans the dashboard, `tiptap-svelte` and `ui` sources for
hardcoded UI copy and validates this catalog. It fails CI on any unsuppressed finding, on a key
that no code references, on prefix or duplicate violations, and on `#` or exact-match ICU.

Suppress a genuine technical string with a reason:

```svelte
<!-- i18n-ignore: product name -->
<span>GitHub</span>
```

```ts
// i18n-ignore: moment format token
const DATE_FORMAT = "MMM D";
```

`// i18n-ignore-file: reason` in the first five lines exempts a data table such as the code-block
language list. Never suppress real copy.

## Add copy

1. Put the string in the file for its area with a prefixed key.
2. `import { m } from "@reintersect/copy/messages";` and call `m.<key>()`; pass variables as an
   object, `m.agents_continue_with_noun({ noun: agentNoun.lower })`.
3. Agent-noun forms (`lower`, `lowerPlural`, `title`, `titlePlural`, `indefinite`) are chosen at
   the call site and passed in; messages never inflect them.
4. Calling `m.*()` at module scope in config objects is fine while there is one locale; a second
   locale would need those reads to become lazy.

## Not copy

User and agent content, Markdown, URLs and route paths, analytics event names, test ids, CSS,
schema literals, error tags, `new Error` text, logs, product and provider names used as data,
emoji names, code-block language names, moment format strings.

## Editor support

The Sherlock VS Code extension (`inlang.vs-code-extension`) shows the English inline next to
`m.*` calls. Use it to read only: its edit, extract and export actions rewrite the catalog into
the last `pathPattern` file and would flatten the file split.
