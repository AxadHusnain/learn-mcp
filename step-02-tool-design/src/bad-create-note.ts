import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * A bad design ON PURPOSE, to compare with create_note in index.ts.
 * Nothing imports this file, so the server never offers this tool.
 * COMPARISON.md explains what is wrong with it.
 */
export function registerBadCreateNote(server: McpServer) {
	server.registerTool(
		// Vague name: handle how? Save, read, change or delete?
		"handle_note",
		{
			// No description, no title and no annotations: the model has only the
			// name to go on, and the host can't tell what the tool might change.
			inputSchema: z.object({
				// Loose schema: nothing is required, nothing is limited, and the
				// names don't say what belongs in them.
				people: z.string().optional(),
				others: z.string().optional(),
				numbers: z.unknown().optional(),
			}),
		},
		// The answer has no id, so the model can't refer to the note afterwards.
		async () => ({ content: [{ type: "text", text: "ok" }] }),
	);
}
