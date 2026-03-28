import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#111827",
        signal: "#ff5b2e",
        haze: "#f5f2eb",
        frame: "#1c2431",
        mint: "#7ce6c4"
      },
      boxShadow: {
        panel: "0 20px 60px rgba(17, 24, 39, 0.16)"
      }
    }
  },
  plugins: []
};

export default config;
