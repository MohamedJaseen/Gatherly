import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#16182a",
        violet: "#635bff",
        mist: "#f6f7fb"
      }
    }
  },
  plugins: []
};

export default config;
