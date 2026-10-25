<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RecapSummaryPlayground from "./RecapSummaryPlayground.svelte";

  const { Story } = defineMeta({
    title: "Recap/Summary",
    component: RecapSummaryPlayground,
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
      docs: {
        description: {
          component:
            "The recap summary, v2: the headline and cited overview, the category chips, the spine (the sections the call's purposes put first) and the topic notes, each item shown once. Picking a chip shows one kind from every section with its topic. Guests, share links and members all read this; the members-only debrief layer fills the lede, annotation and extra-row slots.",
        },
      },
    },
  });

  const PHONE_320 = { viewport: { value: "mobile1", isRotated: false } };
  const PHONE_390 = { viewport: { value: "phone390", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
</script>

<Story name="Decide" args={{ fixture: "decide" }} />

<Story name="Explore" args={{ fixture: "explore" }} />

<Story name="Review" args={{ fixture: "review" }} />

<Story name="Sync" args={{ fixture: "sync" }} />

<Story name="Learn" args={{ fixture: "learn" }} />

<Story name="Pitched, external" args={{ fixture: "pitched" }} />

<Story name="Reintersect owns a step" args={{ fixture: "decide", reintersectStep: true }} />

<Story
  name="Reintersect owns a step, external"
  args={{ fixture: "pitched", reintersectStep: true }}
/>

<Story name="Assess, external" args={{ fixture: "assess" }} />

<Story name="External, guest view" args={{ fixture: "assess", viewer: "guest" }} />

<Story name="Mixed purposes" args={{ fixture: "mixed" }} />

<Story name="Notes only" args={{ fixture: "notesOnly" }} />

<Story name="Every section" args={{ fixture: "everything" }} />

<Story name="Notes with every tag" args={{ fixture: "everything", part: "notes" }} />

<Story name="Debrief slots" args={{ fixture: "everything", slots: true }} />

<Story name="Probable voice" args={{ fixture: "everything", probable: "g1" }} />

<Story name="Probable voice, yours" args={{ fixture: "everything", probable: "m1" }} />

<Story
  name="Probable voice, guest view"
  args={{ fixture: "everything", viewer: "guest", timestamps: false, probable: "g1" }}
/>

<Story
  name="Probable voice, filtered to next steps"
  args={{ fixture: "everything", view: "next-steps", probable: "m2" }}
/>

<Story name="Filtered, next steps" args={{ fixture: "everything", view: "next-steps" }} />

<Story name="Filtered, agreed" args={{ fixture: "everything", view: "agreed" }} />

<Story name="Filtered, to confirm" args={{ fixture: "everything", view: "to-confirm" }} />

<Story name="Filtered, concerns" args={{ fixture: "everything", view: "concerns" }} />

<Story name="Filtered, blocked" args={{ fixture: "everything", view: "blocked" }} />

<Story name="Filtered, open questions" args={{ fixture: "everything", view: "open-questions" }} />

<Story name="Filtered, offer" args={{ fixture: "everything", view: "figures" }} />

<Story name="Filtered, figures without an offer" args={{ fixture: "learn", view: "figures" }} />

<Story name="Filtered, ideas" args={{ fixture: "everything", view: "ideas" }} />

<Story name="Filtered, what worked" args={{ fixture: "everything", view: "what-worked" }} />

<Story name="Filtered, problems" args={{ fixture: "everything", view: "problems" }} />

<Story name="Filtered, changes" args={{ fixture: "everything", view: "changes" }} />

<Story name="Filtered, updates" args={{ fixture: "everything", view: "updates" }} />

<Story name="Filtered, quotes" args={{ fixture: "everything", view: "quotes" }} />

<Story
  name="Filtered, with memory notes"
  args={{ fixture: "everything", view: "concerns", slots: true }}
/>

<Story
  name="Guest, no timestamps"
  args={{ fixture: "everything", viewer: "guest", timestamps: false }}
/>

<Story
  name="Guest, no timestamps, filtered"
  args={{ fixture: "everything", viewer: "guest", timestamps: false, view: "concerns" }}
/>

<Story
  name="Phone 390, guest, no timestamps"
  globals={PHONE_390}
  args={{ fixture: "everything", viewer: "guest", timestamps: false }}
/>

<Story name="Sticky chips mid-scroll" args={{ fixture: "everything", scrolled: 720 }} />

<Story name="Light mode" args={{ fixture: "everything" }} parameters={LIGHT} />

<Story
  name="Light mode, filtered"
  args={{ fixture: "everything", view: "concerns", slots: true }}
  parameters={LIGHT}
/>

<Story name="Phone 390, every section" globals={PHONE_390} args={{ fixture: "everything" }} />

<Story
  name="Phone 390, sticky chips"
  globals={PHONE_390}
  args={{ fixture: "everything", scrolled: 900 }}
/>

<Story name="Phone 320, every section" globals={PHONE_320} args={{ fixture: "everything" }} />

<Story
  name="Phone 320, filtered"
  globals={PHONE_320}
  args={{ fixture: "everything", view: "open-questions" }}
/>

<Story name="Phone, assess" globals={PHONE_320} args={{ fixture: "assess" }} />

<Story name="Phone, pitched" globals={PHONE_320} args={{ fixture: "pitched" }} />

<Story name="Phone, learn" globals={PHONE_320} args={{ fixture: "learn" }} />

<Story name="Phone, notes only" globals={PHONE_320} args={{ fixture: "notesOnly" }} />
