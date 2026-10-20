import { defineConfig } from "vitest/config";

// Unit tests run against a simulated browser (test/unit/harness.ts builds the
// landing page, the campaign token and the network around the library).
export default defineConfig({
	test: {
		environment: "jsdom",
		environmentOptions: {
			jsdom: {
				url: "https://landing.test/verify",
			},
		},
		include: ["test/unit/**/*.test.ts"],
		restoreMocks: true,
		unstubGlobals: true,
	},
});
