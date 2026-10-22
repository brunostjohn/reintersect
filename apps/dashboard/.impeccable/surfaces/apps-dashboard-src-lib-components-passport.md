---
version: 1
slug: "apps-dashboard-src-lib-components-passport"
primary_target: "packages/passport-svelte/src"
related_targets: ["apps/dashboard/src/lib/components/passport", "apps/dashboard/src/routes/(app)/passport"]
---

## Scope and mode

Experience. Full-bleed `/passport`: a tap-through story, a cover, and a pan/zoom map of the member's permissioned memory graph. Product decisions: `~/.claude/plans/passport/DECISIONS.md`. The map's spec is the frozen zoom lab, `~/.claude/plans/passport/lab/zoom-lab.html`. The story and cover spec is story lab v2, `~/.claude/plans/passport/lab/story-lab.template.html`, approved 2026-10-08.

## Audience and job

A member opens their own passport from the avatar menu, or as the payoff after a Slack or Discord import. Success is the feeling that Reintersect knows their work and that this map is theirs alone. The proof is real names, people, decisions and the actions they own.

## Direction contract

THESIS: The member's graph as terrain around their face: theirs in violet, the rest in zinc. It refuses the glowing starfield graph and gradient stat cards.
OWN-WORLD: Direction B in brand colours on zinc grounds, light and dark: terrain contours, named peaks, dots morphing into type icons, a violet summary ring, haloed Geist names, Mono readouts. The story and the cover live in this same world: brand violet on zinc, the terrain and the ring, on one canvas.
STORY: Connections pop out from you and your hills grow. Zooming in, the ring fades, then blurs. Focusing a thing shows its connections, verb first. The story is a camera tour of the map: the time-lapse grows your world as the camera pulls back, people link out from your face, your territories light up on the ring, and weekly decisions stack around it.
FIRST VIEWPORT: Story: the time-lapse panel on the left (at the bottom on phones) with the map growing beside it. Cover: the map at rest beside the bearer's name, with Explore. Map: face centred, name below, inside the summary ring with territories named outside. Readout bottom left, zoom bottom right, Back and close on top.
FORM: Map: Direction B in brand colours, zoom lab v10, code-led. Story and cover: story lab v2, the map's own painter with a camera, per-chapter emphasis and overlays, and DOM panels beside it.
PEOPLE: People are their photo or their real facehash, never an initials disc. This holds on the canvas (the bearer's face, story markers) and in the panels.
COLOUR: Explore is the only purple action. Violet elsewhere marks what is yours and is never a control; chrome stays neutral.
RETIRED: The Musica Viva poster direction is retired for the whole surface. No poster structure, poster renderer, or poster palette comes back to the story, the cover or the map.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Open decisions

- Sharing waits for public-links to merge.
