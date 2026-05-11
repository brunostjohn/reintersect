/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}"],
  presets: [require("./preset")],
};
