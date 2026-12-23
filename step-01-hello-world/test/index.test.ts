import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

/** Sends one MCP request to the Worker and returns the JSON-RPC result. */
async function callMcp(method: string, params: Record<string, unknown> = {}) {
	const response = await exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers: {
			// Real clients always send Host, and the handler checks it to block
			// spoofed requests. This direct call has to set it by hand.
			Host: "localhost",
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
	});
	expect(response.status).toBe(200);

	// The server may answer with plain JSON or with an event stream, where the
	// JSON follows "data: ". Both are allowed by Streamable HTTP.
	const body = await response.text();
	const data = body.split("\n").find((line) => line.startsWith("data: {"));
	return JSON.parse(data ? data.slice("data: ".length) : body).result;
}

it("lists both tools", async () => {
	const { tools } = await callMcp("tools/list");
	const names = tools.map((tool: { name: string }) => tool.name);
	expect(names.sort()).toEqual(["get_time", "greet"]);
});

it("greets a person by name", async () => {
	const result = await callMcp("tools/call", { name: "greet", arguments: { name: "Ayesha" } });
	expect(result.structuredContent.greeting).toBe(
		"Hello, Ayesha! Welcome to Stockroom's MCP server.",
	);
});

it("uses UTC when no timezone is given", async () => {
	const result = await callMcp("tools/call", { name: "get_time", arguments: {} });
	expect(result.structuredContent.timezone).toBe("UTC");
});

it("tells the time in a requested timezone", async () => {
	const result = await callMcp("tools/call", {
		name: "get_time",
		arguments: { timezone: "Asia/Karachi" },
	});
	expect(result.isError).toBeFalsy();
	expect(result.structuredContent.timezone).toBe("Asia/Karachi");
});

it("explains how to fix an unknown timezone", async () => {
	const result = await callMcp("tools/call", {
		name: "get_time",
		arguments: { timezone: "Mars/Olympus" },
	});
	expect(result.isError).toBe(true);
	expect(result.content[0].text).toContain("Asia/Karachi");
});

it("returns 404 for any other path", async () => {
	const response = await exports.default.fetch("http://localhost/");
	expect(response.status).toBe(404);
});

// Proves the server keeps no state between requests: 20 people call greet at
// the same moment, and each one must get their own name back.
it("keeps 20 callers separate", async () => {
	const names = Array.from({ length: 20 }, (_, i) => `User ${i + 1}`);

	// Promise.all sends all the requests together instead of one by one.
	const results = await Promise.all(
		names.map((name) => callMcp("tools/call", { name: "greet", arguments: { name } })),
	);

	results.forEach((result, i) => {
		expect(result.structuredContent.greeting).toBe(
			`Hello, ${names[i]}! Welcome to Stockroom's MCP server.`,
		);
	});
});
