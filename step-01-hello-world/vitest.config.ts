import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// `config: true` reads cloudflare.config.ts, so the tests run in the real
// Workers runtime with the same settings as the deployed server.
export default defineConfig({
	plugins: [cloudflareTest({ config: true })],
	test: {
    testTimeout: 30000, 
  },
});
