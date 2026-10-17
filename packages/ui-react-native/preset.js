const { hairlineWidth, platformSelect } = require("nativewind/theme");

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      fontFamily: {
        sans: platformSelect({ ios: "System", default: "Geist" }),
      },
      fontSize: {
        largetitle: ["34px", { lineHeight: "41px" }],
        title1: ["28px", { lineHeight: "34px" }],
        title2: ["22px", { lineHeight: "28px" }],
        title3: ["20px", { lineHeight: "25px" }],
        headline: ["17px", { lineHeight: "23px", fontWeight: "600" }],
        body: ["17px", { lineHeight: "23px" }],
        callout: ["16px", { lineHeight: "22px" }],
        subhead: ["15px", { lineHeight: "20px" }],
        footnote: ["13px", { lineHeight: "18px" }],
        caption1: ["12px", { lineHeight: "16px" }],
        caption2: ["11px", { lineHeight: "13px" }],
      },
      colors: {
        brand: {
          50: "#f5f3ff",
          100: "#ece9fe",
          200: "#dcd6fe",
          300: "#c2b5fd",
          400: "#a48bfa",
          500: "#9068f7",
          600: "#773aed",
          700: "#6828d9",
          800: "#5721b6",
          900: "#491d95",
          950: "#2c1065",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        elevated: "hsl(var(--elevated))",
        grouped: "hsl(var(--grouped))",
        cell: "hsl(var(--cell))",
        tertiary: "hsl(var(--tertiary))",
        "swipe-action": {
          DEFAULT: "hsl(var(--swipe-action))",
          foreground: "hsl(var(--swipe-action-foreground))",
        },
        info: {
          DEFAULT: "hsl(var(--info))",
          foreground: "hsl(var(--info-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        done: {
          DEFAULT: "hsl(var(--done))",
          foreground: "hsl(var(--done-foreground))",
        },
        tone: {
          neutral: "hsl(var(--tone-neutral-ink))",
          info: "hsl(var(--tone-info-ink))",
          success: "hsl(var(--tone-success-ink))",
          warning: "hsl(var(--tone-warning-ink))",
          danger: "hsl(var(--tone-danger-ink))",
        },
        "block-chart": {
          1: "hsl(var(--block-chart-1))",
          2: "hsl(var(--block-chart-2))",
          3: "hsl(var(--block-chart-3))",
          4: "hsl(var(--block-chart-4))",
          5: "hsl(var(--block-chart-5))",
        },
        chart: {
          1: "hsl(var(--chart-1))",
          2: "hsl(var(--chart-2))",
          3: "hsl(var(--chart-3))",
          4: "hsl(var(--chart-4))",
          5: "hsl(var(--chart-5))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      borderWidth: {
        hairline: hairlineWidth(),
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  future: {
    hoverOnlyWhenSupported: true,
  },
  plugins: [require("tailwindcss-animate")],
};
