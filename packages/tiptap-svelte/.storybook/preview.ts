import "@reintersect/tailwind-config/styles.css";
import "../src/svelte/staticRenderer/tiptap.css";
import type { Preview } from "@storybook/sveltekit";
import { themes } from "storybook/theming";
import StoryProviders from "../src/stories/StoryProviders.svelte";

const preview: Preview = {
  decorators: [() => ({ Component: StoryProviders })],
  parameters: {
    darkMode: {
      current: "dark",
      darkClass: "dark",
      stylePreview: true,
    },
    docs: {
      theme: themes.dark,
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
};

export default preview;
