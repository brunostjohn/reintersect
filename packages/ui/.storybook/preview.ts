import "@fontsource-variable/geist/wght.css";
import "@fontsource-variable/geist/wght-italic.css";
import "@fontsource-variable/geist-mono/wght.css";
import "@fontsource-variable/geist-mono/wght-italic.css";
import "@reintersect/tailwind-config/styles.css";
import type { Preview } from "@storybook/sveltekit";
import { themes } from "storybook/theming";

const preview: Preview = {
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
