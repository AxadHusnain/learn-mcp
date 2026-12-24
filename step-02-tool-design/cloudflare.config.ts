import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-02",
		// Fixes which version of the Workers runtime behaviour we get.
		// Node.js compatibility is already on by default for this date.
		compatibilityDate: "2026-12-23",
		entrypoint,
		env: {
			// The code reads and writes notes through env.NOTES. The id says which
			// KV namespace in the account that is. It is an address, not a secret.
			NOTES: bindings.kv({ id: "eb0f9d8c50044865a2251b611c37fda5" }),
		},
	},
});
