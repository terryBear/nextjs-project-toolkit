import nextJest from "next/jest.js";
import fs from "node:fs";
const app = fs.existsSync("apps/web/next.config.mjs") ? "apps/web" : ".";
export default nextJest({ dir: "./" + app + "/" })({
  testEnvironment: "jsdom",
  testMatch: [
    "<rootDir>/tests/unit/**/*.test.[jt]s?(x)",
    "<rootDir>/src/**/*.test.[jt]s?(x)",
    "<rootDir>/apps/*/src/**/*.test.[jt]s?(x)",
    "<rootDir>/packages/*/src/**/*.test.[jt]s?(x)",
  ],
  testPathIgnorePatterns: [
    "/node_modules/",
    "/__dbtests__/",
    "[.]db[.]test[.]",
  ],
  setupFilesAfterEnv: [
    "@testing-library/jest-dom",
    "<rootDir>/tests/jest.setup.cjs",
  ],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/" + app + "/src/$1",
    "^@repo/ui/(.*)$": "<rootDir>/packages/ui/src/$1",
  },
  clearMocks: true,
});
