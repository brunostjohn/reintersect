# Mobile parity review

This ledger separates implementation, source checks and exercised simulator behavior. The current dashboard and shared authorization contracts are the reference; feature gates remain enforced.

## Approved shape

Home, Inbox, Agents and Search are permanent native tabs. Home launches first. Native Liquid Glass navigation surrounds compact content lists. Each screen family records its hierarchy, permissions, failure recovery and accessibility in a shape brief.

| Family | Implemented scope | Acceptance evidence |
| --- | --- | --- |
| Navigation | Four tabs, workspace switching, favourites and ordering, drafts, recent people, Inbox badge | Clean Release suite exercises Home, Inbox, Agents and Search; its workspace round trip removes and restores private content |
| Account | Email/Google sign-in, admission gate, invitations, domain offers, profile, workspace selection | Fresh email OTP passes; native account switching isolates private circles; live hosted sign-in remains unverified |
| Conversations | Circle posts, replies, threads, mentions, decisions and revisions, agent events, reactions, app streams, bookmarks and gated resources | Native replies, conversation creation/deletion and threaded replies pass; event and permission boundaries have focused source checks |
| Direct messages | Reading, composing, editing/deleting, attachment chooser and typing state | Clean Release suite passes all four DM cases; latest saved message remains visible above the measured composer without a spacer |
| Authoring | Native everyday editor, retained drafts, attachments, server acknowledgement, safe advanced-document handoff | Same-install cold relaunch preserves title/body; the actual circle compose accessory opens the editor, and creation/deletion passes; rejected writes retain input in focused checks |
| Agents | History, streaming, tool answers/rejection, stop/retry, queues, steering/compaction, model/effort, attachments, files/diffs/previews and sharing | Focused lifecycle, permissions and failure recovery checks pass; native history, detail navigation, menu activation, sharing and keyboard clearance are exercised |
| Search | People, circles, posts/replies, agent chats, decisions, files/parts/links and Ask Agent | Clean Release suite enters a query and exercises no-results and scope chips; stale provider credentials block Ask Agent |
| Media | Images/PDF pages, provenance, native video, timestamp navigation and transcript | Renderer, timestamp and failure recovery source checks; live playback/provider fixtures remain unverified |
| Administration | Profile/preferences, membership/access, notifications, integrations, providers/connectors, environment variables, repositories, MCP/API keys, emoji/memory | Native settings, workspace membership and invitations exercised; permission/rejection paths have focused checks |
| Shared copy | One Paraglide catalog consumed by React Native and web | Native Hermes ICU plurals verified; copy audit passes across 3,127 files |
| Runtime | Persistent SQLite, secure random bootstrap, cached reads, scoped drafts and session-bound push | Build 23 passes all 13 native suites and 26 tests on the pinned simulator, including cold draft and account/workspace isolation; CI Android export passes |

## Accepted boundaries

- iPhone is the exercised acceptance target; shared code remains Android-compatible.
- Advanced editor documents remain readable and hand off safely to web editing.
- Video viewing and timestamp navigation are native; advanced video editing remains on web.
- Hosted billing and provider sign-in use the system browser.
- Lists has no shipped web workflow and is excluded.
- Interactive terminals are excluded. Native command output remains readable.
- Notification permission is requested after onboarding when Inbox becomes visible.
- Native build CI and the local simulator suite are separate evidence; neither implies a physical-device run.

## Current validation

The branch is consolidated into one commit over `dev` at `d62b951cc`. Drafts #703–#729 are closed; PR #1776 is their single replacement.

Current mobile Jest passes 47 suites and 100 tests and exits naturally without open handles. Nonincremental mobile, backend, worker, copy, Tiptap, native UI and Effect typechecks pass. Dashboard Svelte checking reports zero errors and one unrelated warning. Tiptap passes 562 Vitest tests and its native Jest renderer test. The two backend integration suites pass 69 tests after narrowing their Better Auth mocks to avoid importing the Bun runtime into Node tests. Copy-audit regressions pass 23 tests; analytics contracts pass nine.

Build 23 passed all 13 Detox suites and 26 tests on the pinned iOS 27 Simulator, `895ABC63-4D27-472F-9B2A-75061A6321F0`. The complete run covers fresh OTP, circle replies and creation/deletion, DM send/edit/delete and attachment controls, creation from the actual circle accessory, same-install cold draft restoration, notifications, Search, settings, account isolation, Home, populated Agents detail and workspace isolation. Its workspace round trip removes a private circle in Sandbox and restores it in Reintersect. The local stack was reconciled without reset after a watcher listener outage; the final run used healthy backend and worker listeners with no concurrent source or package writes. The frozen lockfile accepts the current package manifests.

The agent list's model controls remain compact, its prompt clears the tab bar, and detail retains its native header through loading/error states. Build 22 visually confirms the detail composer and model strip above the keyboard. Build 24 corrects the root new-chat composer gap caused by the tab-bar inset: the composer, model and effort controls remain visible about 13 points above the keyboard in `/tmp/rei-native-build24-new-chat-keyboard.png`, compared with about 84 points before the correction. Detail and DM keyboard captures also show their composers clear of the keyboard. The existing measured keyboard offset is reused for both agent surfaces.

Build 22 opens and closes the native Share sheet through an actual screen tap. Build 23 separately opens the Agent detail header Menu through an actual touch and closes it with Cancel; `/tmp/rei-native-agent-menu-open.png` shows the rendered actions. The accessibility-large menu capture `/tmp/rei-native-agent-menu-large-text.png` shows all nine actions and Cancel readable and reachable. Detox's earlier embedded-header child visibility check rejected the rendered control, and subsequent XCUITest input-runner startups stalled in Apple diagnostics; the touch evidence establishes activation independently of that assertion.

The bounded settled visual pass captured Home, Inbox, Agents, Search, post, DM and settings in light appearance; Home, Inbox, Agents, Search and a populated rich Agent conversation in dark appearance. The seeded `Agent render kitchen sink` fixture contains reasoning, tools, errors, markdown, code, a table, image and system events; captured samples verify populated native text and activity rendering. Build 25 corrects unthemed Agent action, prompt, queue, attachment and compaction icons. `/tmp/rei-native-build25-agent-dark-icons.png` shows Copy and Edit on a dark message and Paperclip on the black composer with readable contrast. Focused icon-row checks, nonincremental mobile typecheck and the exact-UDID iOS Release build pass.

At accessibility-large, changing `content_size` while the simulator app remained foreground initially left Home and Agents text clipped. A same-install cold relaunch rendered both correctly, and a realistic same-process lifecycle—background, change text size, foreground—also reflowed Home correctly (`/tmp/rei-native-home-large-text-resume.png`). The foreground-only simulator switch is a live-change test artifact, not an observed Settings lifecycle defect. The review restored light appearance and standard `large` content size afterward.

The complete four-case DM flow passes; the newest saved message remains visible above the composer without a spacer. Native account isolation signs out of Bruno, signs into Fabia, verifies their private circles are distinct and restores Bruno. The circle compose test taps the actual native accessory before creating and deleting its post.

Checkpoint `c7710100e` passes full unit tests, typechecks, lint, copy audit and all four web E2E shards. Its two build failures identified missing dependency declarations: native UI's navigation peer and mobile Metro's `readable-stream`. Both are declared in their owning packages; the native UI build and local iOS Release builds pass. Native CI also completed the Android export. PR #1776 carries current-head CI separately from this local simulator evidence.

## Review and remaining limits

Independent review found and resolved stale-provider gating, pending invitation input retention, one-time API secret retry and rejected resource/Execute writes. A subsequent complete-diff review found no further confirmed material defect in exact-session OAuth callbacks, active-session push delivery, cache/draft scoping, authorized native destinations or shared-copy startup.

Notification settings refresh OS permission even when token registration fails; the granted-permission/error combination has a focused regression. Home and the workspace picker now await session/member refresh after selecting a workspace, matching the existing onboarding flow. Those refreshes store errors in auth state; ZeroProvider owns the recoverable access-error screen. One build 21 workspace return left Home empty until relaunch. Four instrumented build 22 round trips restored content correctly, so the refresh alignment is not proof of that intermittent observation's cause. Temporary scope diagnostics were removed. Repeated native menu use also exposed a separate Detox/UIKit transition-tracker hang while the rendered Home remained populated.

Live provider authorization, remote push delivery, real agent generation and media playback are not established by source tests. Fully disconnected cached reading has not been exercised: the local proxy does not isolate the simulator's direct backend/Zero traffic, and host networking/shared services must remain undisturbed. Cold-draft persistence and a brief backend outage do not substitute for that check.

No physical iPhone, merge or production deployment is included. See [PR #1776](https://github.com/reintersect/reintersect/pull/1776) for the final current-head combined simulator result, bounded light/dark/large-text review, Android export and CI status.
