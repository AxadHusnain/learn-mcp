import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-03",
		// Fixes which version of the Workers runtime behaviour we get.
		// Node.js compatibility is already on by default for this date.
		compatibilityDate: "2026-12-25",
		entrypoint,
		env: {
			// The code reads and writes notes through env.NOTES. The id says which
			// KV namespace in the account that is. It is an address, not a secret.
			NOTES: bindings.kv({ id: "af92ed2701264a618d3b9001a5a18b39" }),
		},
	},
});
