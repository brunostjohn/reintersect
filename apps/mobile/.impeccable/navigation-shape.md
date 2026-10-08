# Mobile navigation shape

Status: approved for native implementation. Home is the initial screen.

## Job and outcome

Operate mode. A person returning to a Reintersect workspace should reach a familiar circle, a person, an update or an agent conversation without choosing a second navigation mode inside Home.

## Structure

| Bottom tab | First screen | Primary action |
| --- | --- | --- |
| Home | Favourites, drafts when present, circles, then people ordered by recent conversation | Open a destination or compose |
| Inbox | Updates with unread and archived filters | Read, reply, mark read or archive |
| Agents | Recent conversations and active work, with a new-chat action | Resume or start an agent conversation |
| Search | Native search field and workspace results | Find and open a conversation, person or document |

Home is the launch destination. Inbox carries the unread badge. The tab bar is persistent at section roots and each section preserves its navigation position. Conversation and person detail screens keep the established full-screen push and native back gesture.

## Interaction and presentation

- Remove the Inbox/Browse segmented switch. Keep workspace switching, settings and compose in the top toolbar.
- Use the system tab bar, SF Symbols and native Liquid Glass material. Keep labels visible and reserve the Reintersect tint for active controls and selection.
- Home uses compact rows with clear section headings. Favourites join the same scrolling content rather than taking a permanent strip above it. Long names and large text must not collide with unread counts or timestamps.
- Section titles identify the destination; large root titles collapse naturally where supported. Detail screens use inline titles. Create and edit tasks retain native sheets and keyboard behavior.
- Loading preserves list structure. Successful empty states differ from failures, which offer retry. Cached content remains readable offline; a cold cache explains its state.

## Boundaries and verification

Preserve current conversations, permissions, drafts, settings and shared Paraglide copy. No new feed, navigation customization or content claims are introduced. Interactive terminals are excluded by user decision; command output remains in agent chat.

Update routes, universal-link mapping, notification targets and Detox selectors together. Notification permission remains tied to the Inbox actually becoming visible after onboarding. Verify cold launch, tab switching, deep links and back navigation on the selected iOS simulator, then inspect light, dark and large-text states in one batch.
