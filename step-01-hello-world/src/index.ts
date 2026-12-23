import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

/**
 * The factory: builds a brand-new MCP server and adds the tools to it.
 *
 * The handler below calls this for every request. A fresh server each time
 * means one caller's request can never mix with another's, and any copy of
 * the Worker can answer any request.
 */
function createServer(): McpServer {
	const server = new McpServer({ name: "learn-mcp-step-01", version: "1.0.0" });

	server.registerTool(
		"greet",
		{
			title: "Greet someone",
			// The model reads descriptions to decide which tool to call, so they
			// say what the tool does and when to use it.
			description:
				"Return a friendly welcome greeting for one person. Use this when the user asks to greet, welcome or say hello to someone by name.",
			inputSchema: z.object({
				name: z
					.string()
					.trim()
					.min(1)
					.max(100)
					.describe('The name of the person to greet, e.g. "Ayesha"'),
			}),
			outputSchema: z.object({ greeting: z.string() }),
			annotations: {
				readOnlyHint: true,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ name }) => {
			const greeting = `Hello, ${name}! Welcome to Stockroom's MCP server.`;
			return {
				// Text for the model to read, plus the same answer as typed data.
				content: [{ type: "text", text: greeting }],
				structuredContent: { greeting },
			};
		},
	);

	server.registerTool(
		"get_time",
		{
			title: "Get the current time",
			description:
				"Return the current date and time in one timezone. Use this when the user asks what time or date it is, in general or in a particular place. Defaults to UTC.",
			inputSchema: z.object({
				timezone: z
					.string()
					.max(64)
					.default("UTC")
					.describe('IANA timezone name, e.g. "Asia/Karachi". Defaults to "UTC".'),
			}),
			outputSchema: z.object({
				timezone: z.string(),
				iso: z.string().describe("The current moment in UTC, in ISO 8601 format"),
				formatted: z.string().describe("The local date and time in the timezone"),
			}),
			annotations: {
				readOnlyHint: true,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ timezone }) => {
			const now = new Date();

			let formatted: string;
			try {
				formatted = new Intl.DateTimeFormat("en-GB", {
					dateStyle: "full",
					timeStyle: "long",
					timeZone: timezone,
				}).format(now);
			} catch {
				// Intl throws on an unknown timezone. We return a message that says
				// how to fix it, so the model can correct itself and try again.
				return {
					isError: true,
					content: [
						{
							type: "text",
							text: `Unknown timezone "${timezone}". Use an IANA name such as "Asia/Karachi", "Europe/London" or "UTC", then try again.`,
						},
					],
				};
			}

			return {
				content: [{ type: "text", text: `The time in ${timezone} is ${formatted}.` }],
				structuredContent: { timezone, iso: now.toISOString(), formatted },
			};
		},
	);

	return server;
}

// Created once, when the Worker starts. That is safe because the handler holds
// no request data: it only remembers how to build a server (the factory).
// It answers at /mcp and returns 404 for every other path.
const handleMcp = createMcpHandler(createServer, { route: "/mcp" });

export default {
	fetch(request, env, ctx) {
		return handleMcp(request, env, ctx);
	},
} satisfies ExportedHandler;
