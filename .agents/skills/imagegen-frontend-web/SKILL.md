---
name: imagegen-frontend-web
description: Generate premium web-interface reference images for an explicit landing page, marketing site, product page, or visual exploration. Use only when the user asks for generated web design images or comps; this skill produces images, not implementation code.
---

# Web Interface Image Direction

Generate readable, implementation-aware reference images that express one coherent visual system.
Do not write frontend code under this skill; use `image-to-code` afterward only when implementation
is requested.

## Establish the brief

Determine from the request and available product context:

- audience, product, and desired action;
- real sections and content hierarchy;
- brand assets, palette, typography, and tone;
- desktop target width and any required responsive implication;
- visual references or existing product language;
- required states or product UI details.

Use real supplied copy and assets. Do not invent claims, metrics, customer logos, testimonials, or
features merely to make a layout look complete.

## Image count

For a multi-section page, generate one separate horizontal image for each visually distinct section
that needs implementation detail. Derive the section count from the actual content inventory; do
not impose an arbitrary six-, eight-, or twelve-section site.

Generate a single image when one section or one focused direction is requested. Avoid compressed
full-page boards whose typography and component details are unreadable. If a section remains
ambiguous, generate a fresh focused view rather than cropping or enlarging an old composite.

## Create a design bible

Keep these consistent across every image:

- palette and semantic color roles;
- typography character and scale relationships;
- border, radius, shadow, and material treatment;
- icon and illustration language;
- image crop and art direction;
- navigation and CTA treatment;
- content density and spacing rhythm.

Vary section composition without changing the design language. Alternate visual anchors, alignment,
media placement, and density only when the narrative benefits.

## Composition

- Make one element or message clearly dominant per section.
- Keep headlines readable and proportionate to the viewport.
- Use whitespace to group content, not to hide missing substance.
- Give CTAs clear hierarchy and specific labels.
- Keep product UI large enough to understand.
- Use backgrounds and imagery as composition, not decorative filler.
- Keep later sections visually related to the hero without repeating its exact layout.
- Leave implementation-feasible grid, crop, and responsive relationships.

## Avoid generic output

- repeated left-copy/right-image sections;
- every item placed in a floating rounded card;
- card grids nested inside larger cards;
- fake dashboards, KPI strips, or decorative charts;
- random badges and eyebrow labels;
- giant headlines that force the rest of the first view below the fold;
- identical CTA pairs on every section;
- illegible microtext or meaningless placeholder prose;
- gratuitous gradients, glows, glass, and device mockups;
- several unrelated aesthetics in one page.

## Prompt construction

For each image, specify:

1. section purpose and real content;
2. layout and dominant anchor;
3. shared design-bible traits;
4. image/media subject and crop;
5. typography hierarchy;
6. CTA or interaction affordance;
7. background/material treatment;
8. target aspect and readability requirements;
9. details that must remain consistent with preceding images.

Do not rely on vague adjectives such as premium or modern. Describe observable geometry, hierarchy,
materials, and content relationships.

## Review each result

Inspect every generated image at readable size. Reject or regenerate when:

- copy is unreadable or fabricated;
- the hierarchy does not match the section's job;
- the result breaks the shared palette or component language;
- a layout could not respond without losing its meaning;
- the image contains unexplained UI, fake data, or visual clutter;
- multiple sections repeat the same composition;
- the output looks like a mood board instead of an implementable interface.

Return the images in page order with short labels. Mention any section intentionally omitted because
the brief did not supply enough product content.
