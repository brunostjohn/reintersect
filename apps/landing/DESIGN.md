---
name: Reintersect Landing
description: The camera tour of reintersect.com, where one app canvas carries the whole story from ordinary chat to a Decision that remembers why.
colors:
  page: "#080809"
  foreground: "#eeedef"
  soft-foreground: "#a9a6b0"
  prose-grey: "#b9b5c1"
  lead-grey: "#aaa3b6"
  link-grey: "#b6adbf"
  nav-grey: "#b8b6bd"
  muted-note: "#8c8596"
  frame-ground: "#09090b"
  frame-edge: "#303036"
  card-surface: "#131216"
  hairline: "#ffffff13"
  card-edge: "rgb(255 255 255 / 0.08)"
  quiet-fill: "rgb(255 255 255 / 0.06)"
  quiet-fill-hover: "rgb(255 255 255 / 0.1)"
  signal-violet: "#773aed"
  signal-violet-hover: "#6b31d5"
  citation-violet: "#9068f7"
  lilac: "#b99cf9"
  dither-violet: "#8c65f0"
  agent-periwinkle: "#7c80eb"
  replica-background: "hsl(240 10% 3.9%)"
  replica-foreground: "hsl(0 0% 98%)"
  replica-sidebar: "hsl(240 5.9% 10%)"
  replica-surface: "hsl(240 3.7% 15.9%)"
  replica-muted-foreground: "hsl(240 5% 64.9%)"
typography:
  display:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "clamp(80px, 7.65cqw, 116px)"
    fontWeight: 540
    lineHeight: 0.99
    letterSpacing: "-0.04em"
  closing:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "clamp(72px, 6.8cqw, 112px)"
    fontWeight: 500
    lineHeight: 0.98
    letterSpacing: "-0.04em"
  page-title:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "clamp(56px, 5.6cqw, 80px)"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "clamp(38px, 3.7cqw, 58px)"
    fontWeight: 510
    lineHeight: 1.07
    letterSpacing: "-0.035em"
  quote:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "clamp(24px, 2.1cqw, 30px)"
    fontWeight: 450
    lineHeight: 1.42
    letterSpacing: "-0.028em"
  title:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "17px"
    fontWeight: 550
    lineHeight: 1.3
    letterSpacing: "-0.018em"
  body-lead:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.6
  body:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.6
  body-small:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.55
  control:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: "20px"
  note:
    fontFamily: "Geist Variable, Geist Fallback, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  replica-body:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, SF Pro Display, SF Pro, Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
rounded:
  control: "8px"
  frame: "12px"
  card: "14px"
  pill: "999px"
spacing:
  unit: "4px"
  gutter: "72px"
  gutter-tablet: "40px"
  gutter-narrow: "24px"
  gutter-phone: "16px"
  content-max: "1296px"
  finale-max: "1600px"
  header: "72px"
  header-phone: "56px"
  frame-gap: "80px"
  frame-gap-tablet: "56px"
  frame-gap-phone: "40px"
  scene-top: "176px"
  section-block: "128px"
  canvas-width: "1280px"
  canvas-height: "820px"
  replica-sidebar: "288px"
components:
  cta-primary:
    backgroundColor: "{colors.signal-violet}"
    textColor: "#ffffff"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 20px"
    height: "48px"
  cta-primary-hover:
    backgroundColor: "{colors.signal-violet-hover}"
  cta-primary-compact:
    backgroundColor: "{colors.signal-violet}"
    textColor: "#ffffff"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 14px"
    height: "36px"
  cta-quiet:
    backgroundColor: "{colors.quiet-fill}"
    textColor: "{colors.foreground}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "0 20px"
    height: "48px"
  cta-quiet-hover:
    backgroundColor: "{colors.quiet-fill-hover}"
  cta-link:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
  nav-link:
    textColor: "{colors.nav-grey}"
    typography: "{typography.body-small}"
    height: "36px"
  nav-link-hover:
    textColor: "#ffffff"
  header:
    backgroundColor: "rgb(8 8 9 / 0.78)"
    height: "{spacing.header}"
  scene-frame:
    backgroundColor: "{colors.frame-ground}"
    rounded: "{rounded.frame}"
    size: "1280 x 820 native canvas, scaled to the frame width"
  scene-frame-compact:
    backgroundColor: "{colors.frame-ground}"
    rounded: "{rounded.frame}"
    height: "min(70svh, 600px)"
  scene-control:
    textColor: "{colors.soft-foreground}"
    rounded: "{rounded.pill}"
    size: "32px"
  scene-control-hover:
    backgroundColor: "{colors.quiet-fill}"
    textColor: "{colors.foreground}"
  bento-card:
    backgroundColor: "{colors.card-surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.card}"
    padding: "20px 24px 28px"
  portrait-frame:
    backgroundColor: "{colors.frame-ground}"
    rounded: "{rounded.frame}"
    width: "300px"
---

# Design System: Reintersect Landing

## Overview

**Creative North Star: "The Camera Tour"**

One app canvas carries the whole story. The hero shows the full Reintersect app at work, and every later scene is the same 1280 by 820 canvas with the camera moved in onto the moment that matters. The outer page exists to frame that canvas: a near-black ground, off-white Geist, one violet action, and violet ordered dither lighting the empty gap above each frame. Nothing on the outer page competes with the product for spectacle.

The page is a reading column, not a collage. Each scene puts its heading and one line in document flow above an inert frame, the light lives in the gap between them, and a small control row (Pause/Play, Replay, beat dots) sits below. After the story, the page relaxes into plain typographic sections (testimonial, bento, FAQ) and closes on the dimensional eleven-dot mark beside the invitation, then the drawn wordmark footer.

The replica inside each frame is a boundary, not part of this ramp. It carries the dashboard's own dark tokens, system font stack, geometry and Lucide icons; the camera crops and scales it and never restyles it.

**Key Characteristics:**

- Near-black ground (`#080809`) with off-white type and a violet-tinted family of greys.
- One violet fill, reserved for the primary action; lilac (`#b99cf9`) marks focus, footnotes and step numbers.
- Every window into the product or a person is a dark well with a 12px radius and a 1px `#303036` edge.
- Atmospheric light is ordered dither at two device pixels per cell, only in text-free gaps, never blurred.
- Geist Variable alone, with dense negative tracking on display sizes.
- Every responsive change is a container query on the page surface, not a viewport media query.
- Server-rendered first frames, so playback starts where the frame already is; motion is playback, never a gate on reading or on a CTA.

## Colors

A nearly black, very slightly violet-cast neutral field where saturated violet is rare and every grey leans faintly toward lilac.

### Primary

- **Signal Violet** (`{colors.signal-violet}`): The fill of the one primary action ("Get early access", or "Bring your Slack history" on `/compare/slack`), text selection, and the deep ink of the decision dither and the portrait dither. Hover darkens to Signal Violet Deep (`{colors.signal-violet-hover}`).
- **Lilac** (`{colors.lilac}`): Every focus ring, footnote markers, the hover state of compare references, and the bright core of every dither preset. It marks; it never fills a surface.
- **Citation Violet** (`{colors.citation-violet}`): Compare page reference numerals and the targeted source marker, and an ink in the waiting and decision dither presets.

### Secondary

- **Dither Violet** (`{colors.dither-violet}`): The deep ink of the hero, knows and remembers fields (drawn at 0.62 alpha under a 0.8 alpha lilac core).
- **Agent Periwinkle** (`{colors.agent-periwinkle}`): The deep ink of the agent scene's dot screen only. It identifies the agent beat and appears nowhere else.

### Neutral

- **Night Field** (`{colors.page}`): The page ground for every route, the error page and the share card. The scrollbar thumb sits on it in `#625d6b`.
- **Off-White** (`{colors.foreground}`): Headings, quiet button text, active links, beat dot fill, and the bright highlight of the portrait dither.
- **Soft Foreground** (`{colors.soft-foreground}`): The hero subtitle, every scene line, scene control icons, attribution and roles. The default secondary text.
- **Prose Grey** (`{colors.prose-grey}`): Longer reading text: FAQ answers, the testimonial quote, `/about` paragraphs.
- **Lead Grey** (`{colors.lead-grey}`): The 18px lead paragraphs of the closing invitation, the error page and the compare intro and body.
- **Link Grey** (`{colors.link-grey}`) and **Nav Grey** (`{colors.nav-grey}`): Quiet links. Link Grey for footer links and the error page's secondary link; Nav Grey for About, Integrations, vs Slack and Sign in in the header; the current page's link is brighter, never bolder. Both brighten to white on hover.
- **Muted Note** (`{colors.muted-note}`): Notes under CTAs, the footer address and base text, status lines and compare source lists.
- **Frame Ground** (`{colors.frame-ground}`) and **Frame Edge** (`{colors.frame-edge}`): The well and 1px edge of every scene frame, portrait and the share card's mockup.
- **Card Surface** (`{colors.card-surface}`) with **Card Edge** (`{colors.card-edge}`): The bento card body and its inset edge. Card Edge also rules the FAQ rows.
- **Hairline** (`{colors.hairline}`): Footer and compare section rules.
- **Quiet Fill** (`{colors.quiet-fill}`, hover `{colors.quiet-fill-hover}`): The quiet button and scene control hover.

### Replica boundary

The replica tokens (`{colors.replica-background}`, `{colors.replica-foreground}`, `{colors.replica-sidebar}`, `{colors.replica-surface}`, `{colors.replica-muted-foreground}`) are copied from the dashboard's dark theme into `.replica-root` as HSL channel variables. They are kept verbatim so the frame matches the shipped app. They are not the landing's palette and never appear outside a frame or a bento stage.

### Named Rules

**The One Violet Rule.** Signal Violet fills only the primary action. It may appear in the header and again in a section, but a second, different action is a quiet fill or a text link, and lilac marks focus and footnotes without ever filling a surface.

**The Replica Boundary Rule.** The replica keeps the dashboard's tokens, fonts, geometry and icons inside `.replica-root`; the camera may crop and scale it, but outer tokens never restyle it and replica tokens never leak onto the page.

## Typography

**Display Font:** Geist Variable (with the metric-matched `Geist Fallback` over Arial or Helvetica, then `sans-serif`)

**Body Font:** Geist Variable (same stack)

**Replica Font:** the dashboard's own stack, `-apple-system` and SF Pro first with Geist Variable as a fallback, inside frames only

**Character:** One variable sans from 116px down to 13px. Display sizes are heavy for Geist (500 to 540) and tracked tight (-0.035em to -0.04em) so headlines read as solid blocks; reading text sits at normal tracking with generous 1.5 to 1.65 leading and `text-wrap: pretty`, headings use `text-wrap: balance`.

### Hierarchy

- **Display** (540, `clamp(80px, 7.65cqw, 116px)`, 0.99): The hero's two-line "Get back to building." only. 80px at 1100px, `clamp(64px, 14cqw, 96px)` at 800px, `clamp(48px, 15cqw, 64px)` at 0.98 on phones.
- **Closing** (500, `clamp(72px, 6.8cqw, 112px)`, 0.98): The closing invitation and the error page headline. `clamp(64px, 8.8cqw, 88px)` at 1100px, `clamp(38px, 11cqw, 58px)` at 1.02 on phones.
- **Page title** (500, `clamp(56px, 5.6cqw, 80px)`, 1): The `/about` and `/compare/slack` h1 (compare uses a 48px floor). `clamp(40px, 11cqw, 52px)` or `clamp(36px, 10cqw, 52px)` on phones.
- **Headline** (510, `clamp(38px, 3.7cqw, 58px)`, 1.07): Every scene h2 and every after-story section heading, capped at 18ch in scenes and 26ch after. `clamp(32px, 9cqw, 40px)` on phones.
- **Quote** (450, `clamp(24px, 2.1cqw, 30px)`, 1.42): The testimonial, with its payoff sentence at 550 in Off-White.
- **Title** (550, 17px, 1.3): Bento titles and `/about` names. FAQ questions use 19px at 1.4, compare section headings 22px at 500,.
- **Body lead** (400, 18px, 1.6): Scene lines (1.55, 60ch), the closing and error paragraphs (46ch), the compare intro (62ch) and `/about` paragraphs (1.65). 16px on phones.
- **Body** (400, 17px, 1.6): The hero subtitle (with -0.2px tracking), compare section bodies; FAQ answers and compare table cells at 16px.
- **Body small** (400, 14px, 1.55): Bento bodies (46ch) and attribution.
- **Control** (500, 14px, 20px): Buttons, chips and table heads.
- **Note** (400, 13px, 1.5): The backers line under the hero CTAs, footnotes, status lines (500 with tabular numerals).

### Named Rules

**The One Family Rule.** The outer world uses Geist Variable only; hierarchy comes from size, weight between 400 and 550, and tracking, never from a second face, and the replica's system stack stays inside the frame.

**The Tight Display Rule.** Anything 38px and up is tracked between -0.035em and -0.04em with leading under 1.1; anything under 20px keeps normal or near-normal tracking.

## Layout

The page is a single reading column on a named container (`homepage-surface`), and every responsive change is a container query against it. Thresholds: 1100px (tablet gutters, finale stacks), 1099px (bento to two columns, the last card spanning both; the Talk like you do in Slack columns stack), 899px (FAQ and the other compare sections stack), 800px (header compacts, hero stacks), 599px (phone). Scene frames query their own `scene-demo` container and switch to the compact app below 600px; bento stages query `bento-stage` at 26rem.

Two containers carry everything. The story column is `min(100% - 144px, 1296px)`: 72px gutters to a 1296px measure, then 40px gutters at 1100px (the testimonial and after-story sections step straight to 24px), 24px at 800px and 16px on phones. The finale container (closing invitation, footer, error page) is 1600px wide with 72px padding, then 24px at 1100px and 16px on phones. Spacing values sit on a 4px grid.

The header is a 72px sticky band (56px on phones) that overlaps the page with a negative margin; its blurred band fades in over the first 96px of scroll. The hero places two columns centred on each other (the display headline left, nudged up 0.05em so its glyphs rather than its line box sit on the centre line; subtitle, actions and notes in a 360px to 435px column right, 80px apart) above the frame, then the frame follows after an 80px gap (56px tablet, 40px phone). On phones the copy stacks, the primary button fills the width and "Talk to us" becomes a centred text link.

The Slack pile follows the hero as a scene-style section with no frame: the heading "In Slack, every “deal 👍” turns into all of this." (a no-break space keeps the thumbs-up with "deal"), a line linking to `/compare/slack#side-by-side`, then the `/compare/slack` pile cards poured into balanced columns 80px below (56px tablet, 40px phone): all twelve in four columns, nine in three below 1100px, six in two below 900px, and four short ones (Notion, Linear, Slackbot, the sync invite) in one staggered column on phones. Cards keep their tilts, overlap their neighbours by 10px a side and the card above by 14px, and drop in once with the same timing as the compare pile when the heap's top enters the upper three quarters of the viewport; reduced motion and no-JS show the settled heap.

Each scene section opens 176px below the previous one (136px at 800px, 104px on phones) with its heading and line, then the same 80/56/40px gap for the light, then the frame and its control row 12px below. The desktop canvas is native 1280 by 820 with the 288px replica sidebar, scaled to the frame width; scenes frame their moment at 1.4 to 1.8 times that fit. Phones get the compact app at 1x in a `min(70svh, 600px)` window with no inner scroll, measured once per screen width so a browser toolbar sliding in or out never resizes it. The testimonial gets the widest gaps on the page: 280px above it and 280px below (200px at 1100px, about 140px on phones). After-story sections use 128px vertical padding (96px, 64px) with headings 48px above their content.

### Named Rules

**The Copy Above, Light Between Rule.** A scene's heading and line sit in document flow above the frame, the gap between them belongs to the dither light, and nothing but the control row sits beside or below a moving frame.

**The Container Query Rule.** Respond to the `homepage-surface` container, not the viewport, so a section lays out the same wherever it is embedded.

## Elevation & Depth

The outer world is flat. Frames, cards and buttons carry no box-shadow; separation comes from a well that is a shade off the ground, a 1px edge, and space. Depth and atmosphere come from light instead: an ordered-dither field rises from the top edge of each frame into the empty gap above it, feathered away from every text block the scene names in `avoid`, so light never sits beneath copy. Only the playing scene's field animates. The hero field starts as noise and settles into the ordered screen as conversations form; knows and remembers run noise while Reintersect works, then light a find patch above the source.

Portraits on `/` and `/about` are drawn through the same screen (`DitherImage`, Bayer 8 by 8 in Signal Violet, Lilac and Off-White on Frame Ground), with a pointer lens that reveals the photograph inside a radial mask. The closing mark is the only dimensional object: ten rounded graphite pebbles under soft procedural light panels, with a server-rendered SVG standing in until WebGL is ready. Its light follows the mouse anywhere on the page, measured against the closing section and held at its edge once the pointer is outside, so it never snaps back to centre; scrolling re-aims it at the resting pointer.

### Shadow Vocabulary

- **Dithered light** (`dither/presets.ts`): a centred elliptical glow from the frame's top edge, two device pixels per cell. Hero, knows and remembers use Bayer 8 by 8 in Dither Violet with a Lilac core; waiting uses a line screen in Citation Violet; decision a coarse Bayer 4 by 4 in Signal Violet and Citation Violet; agent a dot screen in Agent Periwinkle. The field bleeds 300px above and 220px beside the frame (hero 200px), shrinking at 800px and on phones.
- **Dither stand-in** (`dither.css`): twelve hard-stop radial layers masked by 8 by 8 Bayer level tiles, confined to `--dither-gap` above the frame. It is the first paint, the no-JavaScript view and the fallback when WebGL is missing or lost. The canvas fades in over 480ms while the stand-in leaves over 360ms after a 120ms hold.
- **Header band** (`rgb(8 8 9 / 0.78)` with a 16px backdrop blur): scroll-driven, invisible at rest; solid `#080809` under reduced transparency.
- **Story cursor** (`drop-shadow(0 2px 2px #0008)`): the only shadow the outer page draws, on the pointer inside a frame. Replica popovers keep the dashboard's own shadows.

### Named Rules

**The Dithered Light Rule.** Atmospheric light is ordered dither in the text-free gap above a frame or through a portrait; it is never blurred, never a soft bloom, and never beneath text.

**The Flat Surface Rule.** Frames, cards and buttons separate by tone, a 1px edge and space; outside the replica the only shadow is the story cursor's, and the replica's own popover and card shadows stay inside the frame.

## Shapes

Gently rounded and consistent. Frames and portraits use 12px corners, bento cards a slightly softer 14px, buttons 8px. Scene controls and beat dots are full pills (999px). Edges are always 1px and are drawn as an overlay pseudo-element inside the radius (scene frame, bento card) so the edge sits above clipped content. Dividers are horizontal 1px rules only (FAQ rows, compare sections, the footer); there are no vertical rules and no boxed sections.

**The Frame Rule.** Every window into the product or a person is a Frame Ground well with a 12px radius and a 1px Frame Edge: scene frames, the testimonial and `/about` portraits, and the share card's mockup.

## Components

### Buttons

- **Shape:** 8px corners, 48px tall with 20px horizontal padding; the header's compact size is 36px with 14px padding.
- **Primary:** Signal Violet fill, white Control type. Hover darkens to Signal Violet Deep over 120ms ease-out.
- **Quiet:** Quiet Fill with Off-White text, brightening to Quiet Fill Hover. Used for "Talk to us" beside a primary.
- **Focus:** 2px Lilac outline, 5px offset on page links and 2px on controls.
- **Phone:** in the hero, close and compare action rows the primary fills the column; secondary actions become text links.

### Links

- **Text link:** Off-White with a 1px underline at 35% opacity, `0.22em` offset, going solid on hover. Used for inline actions in FAQ answers and the phone hero's "Talk to us".
- **Quiet link:** Nav Grey or Link Grey, no underline, white on hover over 120ms. Header text links, footer links, the error page's secondary link.
- **Notes:** Muted Note 13px for the backers line under the hero CTAs, led by Jeff's and Leah's faces as 28px dithered circles that overlap by 8px, with their names in Prose Grey at 500. Left-aligned under the buttons, centered under the stacked buttons on phones. The whole line links to Backed by on `/about`, and hovering it underlines the whole sentence.

### Links between pages

When copy mentions something another page covers, the mention links to that page's section: switching from Slack goes to `/compare/slack` (bringing your Slack history goes to its Moving over), coding agents and the Linear, GitHub and Granola sync go to Built in on `/integrations`, and connecting other apps goes to its catalogue. Links use the Text link style inside the sentence, never a trailing "learn more", and a mention never links to the page it sits on. Sections people link to carry short anchors (`#backers`, `#built-in`, `#apps`, `#coming-from-slack`, `#developers`, `#side-by-side`, `#why`, `#who-does-what`, `#add-ons`, `#should-you-switch`, `#moving-over`, `#sources`), and every anchored element on the surface scrolls to 112px below the top (88px on phones) so the header never covers it. Citation numbers link to their source: Citation Violet numbers on `/compare/slack` jump to Sources, and the home Slackbot line's number jumps to its footnote.

### Navigation

- **Header:** sticky, 72px, logo wordmark (150px) left; About, Integrations, vs Slack, Sign in and the compact primary right with 28px gaps, on the story column width. A member who is signed in and past onboarding sees "Go to app" in place of Sign in and "Get early access". At 800px the wordmark shrinks to 136px and About, Integrations, vs Slack and Sign in move into a menu behind a two-line toggle right of the compact primary: a panel drops 6px into place under the header over 180ms with the links as 52px rows at 17px, Nav Grey with the current page brighter, divided by 6% white rules; the lines cross into an X and the header band turns solid while it is open, and Escape, a tap outside or a link closes it. On phones the header is 56px and the wordmark 120px.
- **Skip link:** an Off-White block with Night Field text and 8px corners, revealed at the top left on focus.

### Scene frame (signature)

`SceneDemo` is a figure: the dither field, the inert frame, the cursor, the control row and a screen-reader narration as its caption. The frame keeps the canvas aspect on desktop and transforms a fixed 1280 by 820 camera node; it fades its top 24px when the camera has moved down and its bottom 24px when a desktop cue zooms in. Camera travel takes 600ms on `cubic-bezier(0.77, 0, 0.175, 1)` and reading holds start once travel settles; a cut (Replay, a beat dot) dips the frame's opacity for 160ms; the first play has no cut, because the frame already rests on its first frame and camera. The server renders the first frame for both layouts and a container query picks one before hydration.

### Scene controls

The control row sits 12px under the frame (8px on phones). Pause/Play and Replay are 32px transparent pill buttons with 16px Lucide icons in Soft Foreground, filling with Quiet Fill on hover. Beat dots are 6px pills on 20% Off-White that stretch to 20px for the current beat and fill left to right in Off-White. Reduced motion hides Pause/Play and turns the dots into a stepper.

### Bento card

Card Surface body, 14px corners, a 1px Card Edge overlay. A 288px inert stage holds a replica fragment above a 1px 6% rule, then the Title and a Body small line at 20px 24px 28px padding. Three columns, two at 1099px, one on phones with 12px gaps. Hovering a card brightens the Card Edge to 16%, lifts it 3px and fades in a faint white glare where the pointer entered, which then trails the pointer softly; nothing inside the card moves with the pointer, and only the hovered card responds. Holding a finger on a card brightens the edge, presses it to 98.5% and adds a faint white top glow to the stage. Each hover or tap also plays one flourish that shows the card's claim and returns to rest within 1400ms; hovering back in or tapping again while it runs lets it finish instead of restarting it: Slack channels rise into the import card while a sheen crosses its bar, the Connected pill pops and both messages flash, the search highlight steps down the results and back with a blinking caret, the memory facts flash in violet one after another, the DM promises flash and the hourglass flips, the code drifts left while the block lifts, its status pops and its button presses, and the reactions pop while Leo's avatar bobs.

### FAQ

Plain typographic rows, no accordions. FAQ rows split 5fr to 7fr with 28px vertical padding, and Card Edge rules sit only between rows, none above the first or below the last; the question is Title at 19px, the answer Prose Grey at 16px and 62ch. The close sits a further 56px below the FAQ (48px at 1100px, 32px once the FAQ stacks, 16px on phones), so the space down to the top sphere of the closing mark matches the space above the heading.

### Testimonial

A 300px square dithered portrait (240px at 1100px, 200px on phones) beside a 620px Quote column. The payoff sentence sweeps from Prose Grey to Off-White once over 1400ms when it enters view, and rests swept under reduced motion or without JavaScript. Attribution is Body small in Soft Foreground with the name at 15px and 550.

### Closing invitation and error page

The closing section and the error page share one composition on the finale container: copy 7fr and the eleven-dot mark 5fr with a 24px gap, the mark 500px to 620px tall; at 1100px and below the mark moves above the copy at 320px to 420px wide and bleeds slightly left. Copy is the Closing headline, an 18px Lead Grey paragraph at 46ch, a primary and a quiet button, and a note. The error page scatters the pebbles and assembles them when the pointer enters or focus reaches the home link. `error-page.css` restates the primary button values rather than reusing `.cta-button`.

### Footer

A link band and a wordmark band on the finale container. The link band sits under a Hairline: the mark linking home sits top left with the 12px postal address in Muted Note directly under it, 6px below and aligned with its text (and above the links once the bands stack at 800px), and two Link Grey columns sit on the right, 72px apart (48px at 800px and below, still side by side). The first column holds About, Integrations and Reintersect vs Slack; the second holds the email, X and LinkedIn links. The wordmark band strokes the brand letterforms at `#ffffff38`, cropped at the page edge, and draws them in once over 1600ms per glyph with a 70ms stagger; fine pointers reveal a violet gradient stroke (`#7c4dee` to Lilac) under the cursor.

### About, compare and the share card

`/about`, `/compare/slack` and `/desktop` reuse the header, footer, story column and type ramp. `/desktop` follows the `/about` intro: the 128px Mac app icon (96px on phones), the page title, an 18px lead, then the download button with a 14px Muted Note under it on Macs, or a 16px line and a link to the web app elsewhere. Three facts follow in the calls fact-row style, three columns, two below 900px and one on phones. `/about` opens on the mission in the intro column, then "Team" and "Backed by" as two sections with the same 64px heading, each opening 160px below the last (128px at 1100px, 96px on phones). Team sets the three co-founders' square dithered portraits in a 1040px grid with 48px gaps, 48px under the heading (32px on phones); Backed by sets the two backers on the same grid with the same portrait, name and line but no role; no rules divide them. `/compare/slack` opens on "Turning what your team says into what happens next shouldn't take discipline." and reads top to bottom as contrast, facts, tables, proof, then the switch. Every section heading makes its point, so the headings alone tell the story. There are no app frames or Slack UI; everything outside the Talk like you do in Slack figure is typeset.
- **Hero:** the title, one line saying what Reintersect is, both buttons, and the backers line with Jeff's and Leah's dithered faces (the homepage hero's `Backers`).
- **Talk like you do in Slack (the pile and the flow):** a headline-sized heading straight over two columns 40px apart. Each column opens with its caption, because the windows run long: the label (Slack's mark, the eleven-dot mark), a 22px title and a 17px Lead Grey note, sharing subgrid rows so both windows start at the same height when one title wraps. Each window then shows the same four-message chat in the app's own look (replica avatars, square on the Slack side, 14px names, 15px text) inside a 12px Frame Edge window, so it is plain that Reintersect is chat and keeps every message. Under the Slack chat, the follow-up work piles up as twelve real-looking app fragments, each a 10px-cornered replica tile tilted between -1.8° and 2°, in two loose columns that overlap by 14px vertically; the right column starts beside Sam's message and covers the empty side of the chat window. Left: Claude searching Slack three times (14, 9 and 0 results) and hedging, Claude Code with a pasted thread and repeated Slack MCP searches that picks tour v2 until the user types "search #product again", a Source Control panel updating the same fact by hand in CLAUDE.md, a skill's SKILL.md and brain/decisions.md, the stale Notion page, a calendar invite for a sync to re-confirm the decision, and a standup bot where Maya lists all of that as yesterday's work and names finding the thread as the blocker. Right: the GitHub pull request for five steps with Sam's requested changes, the Linear issue Maya keeps editing while Leo asks which thread, private Granola notes from the sync that still say "fewer steps?", a Slackbot reminder to update the doc, the ticket and the prompt, a company-brain bot marked "Synced just now" that still answers "Most sources say 5 steps", listing its matches (the stale Notion page 92%, the old #design post 88%, Tuesday's "ok but cut it to 3 steps" 61%) so real-time sync is visibly not the fix, and the Slack thread where Priya asks, Maya re-explains and Leo finds out the doc is wrong. Each card except the last carries 14px of extra bottom padding so the next card's overlap never hides its last line. Under the Reintersect chat, the same story with the dashboard's own parts: the Onboarding tour chip on Maya's first message only, Moved to Agreed after Sam, Moved to Decided with the collapsed Decision card, Maya's "@Reintersect do it" with the real mention chip, Moved to Doing, Reintersect's reply with a finished run card (Claude mark), Moved to Done, and Priya's question with the surfacing hook under it. While the columns sit side by side, the height the Slack pile takes beyond the Reintersect window becomes a dashed Lilac 30% slot (12px corners, 17px Lilac text) reading "All the work you didn't have to do.", fading in after the last event; it is hidden once the columns stack. Lilac check lines name each chore that went away ("Nobody filed a ticket.", "Nobody wrote the doc.", "Nobody wrote a prompt.", "Nobody briefed Claude Code.", "Nobody explained it twice."). When the figure's top enters the upper three quarters of the viewport it plays once: the pile drops in piece by piece (180ms apart, a slight overshoot) while the Reintersect events fade up 240ms apart; reduced motion and no-JS show the finished state. Below 600px the pile becomes one stack in story order with alternating tilts. The heading reads "Talk like you do in Slack. / Quit your second job." and the captions read "Slack just stores messages. / Turning “deal 👍” into a doc, a ticket, and a prompt is still up to you." against "Reintersect does the second job. / The conversation is the doc, ticket, and prompt.", each with a screen-reader narration of its side. No dither in this section.
- **Slack hears everything your team says and understands none of it.:** three facts with Hairline rules only between them, none under the heading, the claim at `clamp(22px, 2cqw, 28px)` in a 5fr column and the sourced body in 7fr. Each body carries numbered citations to Slack's terms and docs, Reuters, a Hacker News thread, Slite's company-brain survey and an arXiv study, listed in Sources in the order they first appear.
- **Somebody on your team does all of this today.:** the sourced table with a sticky head (On Slack, On Reintersect), Hairline rows and Citation Violet references. Every row is a job the left-hand pile already showed (catching up, joining a call late, status, being asked again, docs and tickets, stale tickets and notes, briefing coding agents, following up after a call, chasing promises, new hires, paying for AI, partners). The Slack cell names the person stuck with the job, and an agent only appears there as something someone had to ask or clean up after. The Reintersect cell says what happens instead, as a short verdict, never a paragraph. The column heads read as the Slack glyph and "Slack" and the Reintersect mark and "Reintersect", and when the table stacks (at most 899px) the same marks label every cell, in the Talk-like-Slack side label style, and the first row drops its top Hairline so nothing sits between the heading and the first job. Stacked, the table is collapsible: four rows show, the fourth fading out under a quiet "Show all 13" button with a chevron and a 12px backdrop blur. Opened, the same button reads "Show less" and floats as a translucent, blurred pill 16px above the bottom of the screen while the table is in view, coming to rest under the last row; closing it scrolls the heading back into view when it is above the screen, and opening moves focus to the first revealed row. On wider screens all thirteen rows show and the button is gone.
- **Already patched Slack with Claude, Linear, or Notion?:** the same table with three columns for Claude in Slack, Slackbot, Cursor or Devin in Slack, Linear in Slack, Notion, Supermemory and other memory layers, and a company brain the team built. The column heads carry an icon at every width: a green circle-check (`#4ade80`) for Good at, an amber circle-alert (`#f0b354`) for Still on you, and the Reintersect mark for With Reintersect; when the table stacks, the same labels head every cell. Good at credits what each tool really does, from its own docs, so Still on you, the upkeep each one leaves a person, reads as fair. Every cell ends with a period, and its label column narrows to 19%. Stacked, it collapses the same way as the table above: three rows, the third fading under "Show all 7", and the floating "Show less" pill once open.
- **Proof:** Konstantin's homepage quote with his dithered portrait (240px, 160px on phones) beside it, the payoff clause in Foreground, the homepage attribution under it, the pair centered on the page like the homepage testimonial. It sits the same section gap below the add-ons table as Should you switch? sits below it (176px, 152px at 1100px, 112px on phones).
- **Should you switch?:** Switch if and Stay on Slack if as two columns of Hairline-ruled lines (six lines against two) with no rule between each heading and its first line, then Moving over with the integrations page's two bento cards (Slack history import and Connect), then Sources and the homepage close.
- **Phones:** below 900px the panels, facts and switch columns stack and the tables stack into labelled blocks; below 600px the moving cards stack too.

Every page has its own 1200 by 630 share card, each with the wordmark top left on the Night Field. The homepage card is a render of the real hero canvas under the hero dither stand-in. The `/compare/slack` card sets the same chat side by side under Slack and Reintersect labels: the Slack window buried under the pile, the Reintersect window calm under the dither stand-in. The `/about` card sets the three co-founders' dithered portraits in Frames across the full header width with their names and roles, `/integrations` centres "Bring everything with you." between the wordmark and a bottom-left row of muted integration marks, beside a full-height Frame holding the homepage's onboarding-checklist thread from the ask to the pull request, and `/desktop` left-aligns the Mac app icon over "Reintersect for Mac" with no dither.

`/integrations` reuses the same 25% heading column as `/compare/slack` for the Slack and Discord pair, Built in, and the catalogue, in that order. Sections carry no Hairline rule, and the page ends on the homepage close, as `/about` and `/compare/slack` do. Space alone separates them: 224px between sections (176px at 1100px, 128px on phones), 176px from the intro to the first. The page opens on "Bring everything with you." The pair and Built in each carry a line under the heading: switching without starting over or leaving anyone behind, and GitHub, Linear and Granola syncing into the context graph as they change. The pair and Built in are bento cards (`BentoCard`, the same stage, glare and 1400ms flourish as the homepage bento) in a two-column grid, each stage showing the integration working in the app. Built in cards rest on the moment's starting frame and play it to the finished frame on hover or tap, hold it while hovered and for 3s after, then crossfade back over 600ms, so nothing ever snaps to a different state; reduced motion shows the finished frame. GitHub (a draft pull request block under an agent message that merges, the conversation moving from Doing to Done) and MCP servers (the settings row for a fictional Fathom server beside an agent run that finds and uses its tool) span both columns, Linear (an issue chip with its hover card) and Granola (a note card that the remembered facts it became rise out from under) share a row, Coding agents (the homepage's repository memory card) and Webhooks (the circle's app log as the dashboard draws it: the All apps filter, the subscribe bell and add buttons, Search titles, then Deploys rows with the stream glyph, the app name and topic tag on the first row and a finished event arriving at the bottom) share the last, and the pair reuses the homepage's import and Connect fragments and card copy. "Build your own." breaks out of the column grid as the page's one peak: a scene heading and line, the hero dither rising 80px above a 600px Frame that splits into a Card Surface code pane (the scaffolded Task block in a system mono stack, tags in Lilac, strings in Link Grey, keywords in Muted Note; a line too long for the pane wraps onto a hanging indent with no number of its own, never clipped or faded) and a replica chat where Leo posts the block it renders. When half the frame has been in view for 200ms the code types in, the field settles from noise to the ordered screen, the block assembles, its button presses while the `action` line lights, and the status turns from In progress to Done; server render, no JavaScript and reduced motion show that finished frame. Under the frame, developers.reintersect.com is a 52px text link with a Lilac arrow, beside `npm create reintersect@latest` on a Quiet Fill with a copy button that turns into a check. Below 900px the preview sits above the code and the domain breaks after "developers.". The catalogue is a sticky full-width search bar (the category picker sits inside its right end behind a short divider, with the result count before it while a search or category is active) over rows of tiles with Hairline rules only between rows, none under the toolbar or after the last row (3 columns, 2 at 1100px, 1 on phones), each with the vendor logo on a light rounded square so dark marks stay visible (a logo that is itself a rounded tile fills the square edge to edge instead, with a faint inner ring that brightens on dark tiles and a light underlay showing through any cut-outs; a white or yellow mark sits on a dark square), the name, one category and a two-line description; it pages 48 at a time with "Show more". The bento has seven cards on a six-column desktop grid: the first two (Slack history and Connect) split the first row in half, the next three share the second row, and the sixth (the SDK card, "Missing something? Ask for it.") takes two thirds of the last row beside the seventh.

## Do's and Don'ts

### Do:

- **Do** show every product moment as the same 1280 by 820 canvas, cropped and scaled by the camera, 1.4 to 1.8 times the fit on the moment.
- **Do** keep each scene's heading and line in document flow above the frame, with the narration as the figure caption.
- **Do** leave the 80px, 56px or 40px gap above every frame text-free for the light, and name the copy block in the field's `avoid` selector.
- **Do** use the shared CTA primitives: the 48px primary and quiet buttons, the 36px compact primary in the header, and the underlined text link.
- **Do** give every interactive element the 2px Lilac focus outline.
- **Do** write responsive rules as container queries on `homepage-surface` (or the frame's and bento stage's own containers).
- **Do** server-render a scene's first frame and keep it, with its first camera, until the scene plays, so playback never snaps; show the finished frame under reduced motion.
- **Do** frame portraits and product the same way: Frame Ground, 12px corners, a 1px Frame Edge.

### Don't:

- **Don't** fill a second, different action with Signal Violet; it is a quiet button or a text link.
- **Don't** put light beneath text, blur it, or add soft blooms or gradient glows; light is ordered dither only.
- **Don't** add box-shadows to frames, cards or buttons.
- **Don't** restyle the replica to suit the page, or use replica tokens or its system font stack outside `.replica-root`.
- **Don't** scroll-scrub, pin or snap story sections; the header, the compare table head and the `/integrations` search toolbar (above 800px) are the only sticky elements.
- **Don't** place paragraphs beside a moving frame, or build feature cards with dialogs, carousels or swipe rails.
- **Don't** put tabbable elements inside a frame; frames are inert, `aria-hidden` and `data-nosnippet`.
- **Don't** build a Slack UI replica anywhere.
- **Don't** introduce a second typeface on the outer page.
