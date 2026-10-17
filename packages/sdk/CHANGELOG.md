# Changelog

## Unreleased

### App icon set in code

`createReintersectApp` takes `icon: "./icon.png"`, a path to a PNG, JPEG, GIF, WebP or AVIF file in
the project, 1 MB or smaller. `reintersect check` reports a missing, empty, oversized or unsupported
file, and `reintersect deploy` uploads it and deploys the version with its asset id. The icon goes
live when a production version that carries it is published, and while the live version sets one,
Settings shows it as set in code. `reintersect dev` never uploads it, and `manifestOf` leaves `icon`
out. The app-level `icon` was an asset id before and is now a file path; block and message action
icons are still Lucide names.

### Search objects and memories

The app client calls the search object and memory endpoints, so you no longer reach for `fetch`.
Both clients have them: `createReintersectClient(app, options)`, the `reintersect` in handler
contexts and `ReintersectAppClient.make` in `@reintersect/sdk/effect`.

#### Added

- `searchObjects.upsert({ kind, externalId, title, url, subtitle?, body?, updatedAt, visibility })`
  (`PUT /v0/search/objects`), which answers the stored object with `applied`. `updatedAt` is a
  `Date`, and `kind` is one of your app's reference kinds. Needs `search:write`.
- `searchObjects.remove({ kind, externalId })` (`DELETE /v0/search/objects/:kind/:externalId`).
  Needs `search:write`.
- `memories.create({ text, circleId?, about?, source? })` (`POST /v0/memories`), which resolves once
  Reintersect has queued the memory. Needs `memories:write`.
- The types `SearchObjectInput`, `SearchObject`, `SearchObjectVisibility` and `MemoryInput`, the error
  unions `ReintersectSearchObjectsUpsertError`, `ReintersectSearchObjectsRemoveError` and
  `ReintersectMemoriesCreateError`, and `ReintersectAppReferenceKindNotSearchableError`.
- The testing kit records `searchObjects.upsert`, `searchObjects.remove` and `memories.create`
  pushes.

### Block UI v2

Blocks now describe what things are, and Reintersect decides how they look. You pass structure,
numbers, states and whether an action is destructive. Reintersect picks the spacing, which button is
primary, the colours, how labels wrap and how the block adapts to narrow widths. This is a breaking
change with no compatibility layer: a tree that uses a removed prop fails validation.

The fixed anatomy applies to every block: `Header`, then the body, then one `Actions` row, then
`Footer`. The root `Actions` must be the last part of the body, and buttons go only in that row, in a
`Row` or (as a form's submit) at the end of a `Form`. Sections sit one deep at the block, tab or form
level, and callouts hold text only.

#### Removed exports from `@reintersect/sdk/components`

| Removed | Use instead |
| --- | --- |
| `Spacer` | Nothing. Spacing comes from how siblings relate; group related content in a `Stack` or `Section`, or separate it with a `Divider`. |
| `Underline` | Nothing. Links are the only underlined text. |
| `SubmitButtonProps` and `<Button type="submit">` | `Form`'s `submitLabel`, which is now required and adds the form's submit row. |
| `Emphasis` | Nothing. The first non-destructive button in the root `Actions` is primary and the rest are secondary. |
| `Size` | Nothing. Buttons are sized by where they sit: full size in `Actions`, small in a `Row`. Text has one size per role. |
| `Gap` | Nothing. Gaps come from Reintersect's spacing roles. |
| `TextTone` | `Text`'s `muted` prop. |

#### Removed and changed props

| Component | Removed or changed | Use instead |
| --- | --- | --- |
| `Text` | `tone`, `size` | `muted` for secondary text. |
| `Section` | `divider` | Nothing. Sections get group spacing around them. |
| `Stack`, `Row`, `Columns` | `gap` | Nothing. Spacing roles. |
| `Row` | `wrap`; any children | One or two `Text` or `AvatarStack`, then up to three `Button` or `Menu` accessories. Put badges inline in a `Text`. |
| `Button` | `emphasis`, `size` | Primary is structural, and size comes from the context. |
| `Button`, `MenuItem` | `disabled`, `disabledReason` | Hide what doesn't apply. Reintersect dims controls, with the reason, when a member can't act. |
| `Button`, `MenuItem` | Destructive styling | `destructive: true` on the action. The SDK writes `intent: "destructive"`, which brings the confirm and the danger style. |
| `Button`, `Menu`, `MenuItem` | `icon` takes any `IconName` | `ActionIconName`: every icon except `loader`, `x` and the four chevrons. |
| `ChoiceGroup`, `Toggle`, `TextInput`, `DateTimePicker`, `Select` | `labelHidden`, `disabled` | Labels are always visible. Return `final` or stop rendering a control to stop input. |
| `ChoiceGroup` labels (`ChoiceLabel`) | `tone` | Nothing. Choices aren't coloured. |
| `Form` | Optional `submitLabel` | `submitLabel` is required. The form's last row holds only its submit. |
| `Callout` | `icon` on a toned callout; any content | A toned callout shows its tone's glyph, so only neutral callouts take `icon`. Callouts hold `Text`, `Prose` and `MetaList` only. |
| `Badge` | `icon` with a non-neutral `tone`; `swatch` with `tone` or `icon` | Three shapes: plain with an optional `icon`, toned, or `swatch` alone. |
| `Icon` | `tone` without `label` | A toned icon needs a `label`. |
| `Status` | Required `label` | `label` is optional and defaults to the state's word. |
| `Header` | `leading` as any content | One `Icon`, `Person` or `Status` element. |
| `Metric` | String `value`; `delta.label`, `delta.direction`, `delta.tone` | A numeric `value` with `format`, `unit` and `currency`, and `delta: { value, percent?, goodWhen? }`. Percent values are fractions: `0.08` is 8%. |
| `Progress` | `valueLabel`, `tone` | Derived text from `value`, `max` and the new `unit` (which needs `max`). |
| `Table` columns | `align` | Number columns align to the end on their own, and take `format`, `unit` and `currency`. |
| `Table` cells (`BadgeCell`) | `swatch` | `tone`, or a swatch `Badge` outside the table. |
| `Table` status cells | Required `label` | `label` is optional. |
| `Chart` | Free-form `unit` | `format`, `unit` (up to 12 characters, plain numbers only) and `currency`. |
| `ConfirmSpec` | `confirmLabel`, `tone` | `{ title, body? }`. The dialog's button repeats the trigger's label, and only destructive actions get the danger style. |
| `Tone` | `"done"` | `"success"`. `StatusState` keeps `"done"`. |
| Action and answer `notice` | `tone: "done"` | `tone: "success"`. |

#### Added

- `NumberFormat` (`"number" | "percent" | "currency" | "duration" | "bytes"`) and
  `NumberDisplayProps`, used by `Metric`, `Chart` and number columns in `Table`.
- `MetricDelta`, the `{ value, percent?, goodWhen? }` shape of a metric's change.
- `ActionIconName`, the icons buttons and menus accept.
- `Text`'s `muted` prop.
- `Progress`'s `unit` prop.
- `Select`'s `selectedLabel`, the label a search select shows for its `value` before anyone searches.
- `audience` on each `Button` and `Menu` in the root `Actions`, so one row can show different buttons
  to different people. The primary button comes from the buttons each viewer can see.

#### New validation

- Labels are capped by visible characters: 32 for buttons, menus, tabs, chips and fact and metric
  labels, 24 for table columns and chart series, 60 for section titles, fields and options, 80 for
  titles, and 280 for descriptions. Labels need visible text and are unique within their group.
- `Tabs` hold 2 to 6 tabs, `Metrics` and `MetaList` hold at most 6 items, and `Columns` can't hold a
  `Table`, `Chart`, `Prose`, `Heading` or `Code`.
- A collapsed `Section` needs a `title` or a toggle button. Stacks, sections, tabs and forms don't
  nest.
- Struck text can't be a link, and a linked header's title can't hold links.

#### Testing kit

- `ButtonInfo` drops `disabled` and gains `intent`.
- `ButtonConfirm` is `{ title, body? }`.
- The kit and `reintersect check` run the validator Reintersect's server runs, signed in or not, so
  two root `Actions` rows, a link in a linked `Item` or `Header` title, an empty `Code` and a
  `Section` inside a `Section` now fail locally with the server's message.
- Issues name components as you write them and say where they are, such as
  `<Section> can't hold <Section> here (in the second <Section>, at content[0].content[0])`. The
  server's messages changed the same way: `Tabs hold 2 to 6 tabs` instead of a node name.
- `textOf` is the server's agent projection: facts read `Label: value`, numbers are formatted and
  buttons read `[Label]`. Trees from `host.visible` drop the `audience` they passed.
- Trees from the host (`block.tree`, an act result's `tree`, `host.visible`) carry their action
  table, so `expectTree(block.tree)` checks bound buttons instead of failing on them. A tree you
  build by hand skips the action check.
- In the test host, a first answer is deferred only after 3 seconds on the test clock. The clock
  jumps through sleeps on it and keeps pace with real time while your handler awaits real work, so
  a `fetch` that takes 10ms no longer reports `deferred`.
- `expectProgression` names the step no answer matched and says coalescing may have skipped it.

#### Streamed answers

- When a stream ends within 500ms of its last value, that value goes out once, as the final update.
  It used to be sent as an update and again as the final. A stream that ends later still sends its
  last value again with `final: true`, because the answer has to close. The SDK now waits 500ms
  after an answer arrives before sending the latest one.

#### `reintersect check`

- It warns about a percent written as a whole number above 1, such as `8` for 8% in a
  `Metric` with `format: "percent"`, a percent delta or a percent table cell: "This percent is 800%.
  Percent values are fractions, so 8% is 0.08."

#### Package

- Every build starts from an empty `dist`, so a local `npm pack` ships only the current chunks, and
  the build no longer emits an empty `jsx-runtime` chunk.
