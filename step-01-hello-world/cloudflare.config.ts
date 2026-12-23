import { defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-01",
		// Fixes which version of the Workers runtime behaviour we get.
		// Node.js compatibility is already on by default for this date.
		compatibilityDate: "2026-12-22",
		entrypoint,
	},
});
