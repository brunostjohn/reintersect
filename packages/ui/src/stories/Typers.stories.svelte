<script module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Typers } from "#lib/components/ui/typers/index.js";

  const { Story } = defineMeta({
    title: "Components/Typers",
    component: Typers,
    tags: ["autodocs"],
    argTypes: {
      members: {
        control: { type: "object" },
        description: "Array of TypingMember objects to display",
      },
      class: {
        control: { type: "text" },
        description: "Additional CSS classes",
      },
    },
    args: {
      members: [
        {
          id: "cmao5r0yt0000sldml15grfup",
          firstName: "Bruno",
          lastName: "St John",
          image:
            "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&h=150&fit=crop&crop=face",
        },
      ],
      class: "",
    },
  });
</script>

<!-- Single member typing -->
<Story
  name="Single Member"
  args={{
    members: [
      {
        id: "cmao5r0yt0000sldml15grfup",
        firstName: "Bruno",
        lastName: "St John",
        image:
          "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&h=150&fit=crop&crop=face",
      },
    ],
  }}
/>

<!-- Two members typing -->
<Story
  name="Two Members"
  args={{
    members: [
      {
        id: "cmao5r0yt0000sldml15grfup",
        firstName: "Bruno",
        lastName: "St John",
        image:
          "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&h=150&fit=crop&crop=face",
      },
      {
        id: "cmao5w8gb0000slryuzgzh5fu",
        firstName: "Evan",
        lastName: "Gordon",
        image:
          "https://images.unsplash.com/photo-1494790108755-2616b612b786?w=150&h=150&fit=crop&crop=face",
      },
    ],
  }}
/>

<!-- Three members typing -->
<Story
  name="Three Members"
  args={{
    members: [
      {
        id: "cmao5r0yt0000sldml15grfup",
        firstName: "Bruno",
        lastName: "St John",
        image:
          "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&h=150&fit=crop&crop=face",
      },
      {
        id: "cmao5w8gb0000slryuzgzh5fu",
        firstName: "Evan",
        lastName: "Gordon",
        image:
          "https://images.unsplash.com/photo-1494790108755-2616b612b786?w=150&h=150&fit=crop&crop=face",
      },
      {
        id: "Vo8ZkPZyhxM0NT8aTO6qrgxkqPPZZi1e",
        firstName: "Fabia",
        lastName: "Becaus",
        image:
          "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&h=150&fit=crop&crop=face",
      },
    ],
  }}
/>

<!-- Four members typing (shows overflow) -->
<Story
  name="Four Members"
  args={{
    members: [
      {
        id: "cmao5r0yt0000sldml15grfup",
        firstName: "Bruno",
        lastName: "St John",
        image:
          "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&h=150&fit=crop&crop=face",
      },
      {
        id: "cmao5w8gb0000slryuzgzh5fu",
        firstName: "Evan",
        lastName: "Gordon",
        image:
          "https://images.unsplash.com/photo-1494790108755-2616b612b786?w=150&h=150&fit=crop&crop=face",
      },
      {
        id: "Vo8ZkPZyhxM0NT8aTO6qrgxkqPPZZi1e",
        firstName: "Fabia",
        lastName: "Becaus",
        image:
          "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&h=150&fit=crop&crop=face",
      },
      {
        id: "cmao46f7y0000slj3wzgzqbb2",
        firstName: "Bruno",
        lastName: "Re",
        image: undefined,
      },
    ],
  }}
/>

<!-- Five members typing (shows overflow) -->
<Story
  name="Five Members"
  args={{
    members: [
      {
        id: "cmao5r0yt0000sldml15grfup",
        firstName: "Bruno",
        lastName: "St John",
        image:
          "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&h=150&fit=crop&crop=face",
      },
      {
        id: "cmao5w8gb0000slryuzgzh5fu",
        firstName: "Evan",
        lastName: "Gordon",
        image:
          "https://images.unsplash.com/photo-1494790108755-2616b612b786?w=150&h=150&fit=crop&crop=face",
      },
      {
        id: "Vo8ZkPZyhxM0NT8aTO6qrgxkqPPZZi1e",
        firstName: "Fabia",
        lastName: "Becaus",
        image:
          "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&h=150&fit=crop&crop=face",
      },
      {
        id: "cmao46f7y0000slj3wzgzqbb2",
        firstName: "Bruno",
        lastName: "Re",
        image: undefined,
      },
      {
        id: "cmao5w8gb0000slryuzgzh5fi",
        firstName: "Austin",
        lastName: "Powers",
        image:
          "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&h=150&fit=crop&crop=face",
      },
    ],
  }}
/>

<!-- Empty state (no members) -->
<Story name="Empty State" args={{ members: [] }} />

<!-- Test with invalid member IDs -->
<Story
  name="With Fallback Avatars"
  args={{
    members: [
      {
        id: "cmao46f7y0000slj3wzgzqbb2",
        firstName: "Bruno",
        lastName: "Re",
        image: undefined,
      },
    ],
  }}
/>
