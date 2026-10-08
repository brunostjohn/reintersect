# Reintersect mobile

<!-- impeccable:product-schema 1 -->

## Platform

ios

## Product Purpose

Bring Reintersect's current workspace conversations, people, agents, decisions and administration to a native phone app. People must be able to read, respond and continue their work from the phone.

## Capabilities and Constraints

- iPhone is the acceptance target. Shared implementation remains Android-compatible.
- Current shipped web functionality is the parity reference. Lists has no shipped workflow and is excluded.
- Everyday composing uses the native editor. Advanced documents remain readable and hand off to web editing when the native editor cannot preserve them losslessly.
- Video viewing and timestamp references are native. Advanced video editing remains on web.
- Settings and administration are native; hosted billing and provider sign-in use the browser.
- Notification permission is requested after onboarding when the Inbox is visible. Settings reflect the operating system's permission state.
- Product copy comes from the same Paraglide catalog as the web app.
- Persistent drafts, offline cached reading and account isolation require simulator verification.
- Interactive terminals are excluded from the mobile app by user decision. Agent command output remains readable in chat.
- Interface states: nothing renders a skeleton for a surface that might be empty; optimistic actions never show a "Saving…" or other pending state, only errors; options the current agent, plan or platform does not support are hidden, never shown disabled.

## Brand Commitments

- The phone app mirrors the web app's mobile layout (`apps/dashboard` at phone width): the same structure, hierarchy, components, icons and copy keys. A surface that diverges from the web is a bug.
- The chrome stays native iOS 26 and 27 Liquid Glass: expo-router native stack headers with the glass back button, `Stack.Toolbar` items and UIMenus, native tabs, native sheets and search bars. The PWA's own top bar is never reproduced, and no screen draws its own header.
- Type is Geist, as on the web. Rebuilt surfaces use the web's Tailwind sizes.
- Icons are lucide, the same icon the web uses for the same action. Native chrome shows generated template images of the same glyphs. SF Symbols are not used.
- Colours are the web's zinc neutrals. The brand lives in one violet tint (#773aed light, #9068f7 dark), used only for interactive affordances, selection and unread. Beyond the tint it lives in facehash avatars, agent Blobatars, bare circle emoji and the content itself.
- Settings look like the web's settings under native glass chrome: in-content headings, outlined cards with full-width dividers, lucide icons and bordered fields. They do not imitate the iOS Settings app.
- Tabs are Home, Inbox and Agents, plus Search as the detached Liquid Glass search circle (the iOS 26 `UISearchTab`, promoted on iOS 27). Home is the launch destination.
- Home has no title. The toolbar workspace switcher is its identity.
- People are round. Workspaces, Slack teams and org logos are rounded squares. Circle emoji are bare.
- Copy never uses em dashes, and the product is always "Reintersect", never "Rei".

## Evidence on Hand

The current dashboard, shared backend contracts, recovered mobile implementation and seeded simulator data establish the product's workflows. The dashboard rendered at phone width is the visual reference for every surface below the native header. See `../../docs/apps/mobile.mdx` for scope and acceptance requirements, and `DESIGN.md` for the implemented visual system and which surfaces are rebuilt to web parity.

## Product Principles

- Make the main tasks directly reachable on a phone.
- Preserve user work across failed requests and relaunches.
- Keep permission boundaries consistent with the backend.
- Make content look and read like the web app, so a member moving between phone and desktop sees one product.
- Use native navigation, gestures, chrome and controls around that content.
