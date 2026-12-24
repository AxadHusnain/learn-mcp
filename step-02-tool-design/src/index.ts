import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import {
	findNote,
	listNotes,
	note,
	noteKind,
	noteSummary,
	PAGE_SIZE,
	removeNote,
	saveNote,
} from "./notes.ts";

const noteId = z
	.string()
	.trim()
	.min(1)
	.max(40)
	.describe("The note's id, exactly as list_notes or create_note returned it");

/** The same answer twice: text to read, and typed data that code can rely on. */
function result<T extends Record<string, unknown>>(text: string, structuredContent: T) {
	return { content: [{ type: "text" as const, text }], structuredContent };
}

/**
 * A failed call. isError tells the model that this is not a normal answer, and
 * the message says what went wrong and what to do next, so it can recover.
 */
function failure(message: string) {
	return { isError: true, content: [{ type: "text" as const, text: message }] };
}

function noteNotFound(id: string) {
	return failure(
		`No note has the id "${id}". The id is wrong, or the note was already deleted. Use list_notes to find the right id, then try again.`,
	);
}

/**
 * Runs a tool's work. If something unexpected breaks (for example KV can't be
 * reached), the details go to our logs and the model gets advice it can use.
 */
async function orFailure<T>(advice: string, work: () => Promise<T>) {
	try {
		return await work();
	} catch (error) {
		console.error(error);
		return failure(advice);
	}
}

// Annotations are hints that help the host decide when to ask the user first.
// openWorldHint is false throughout: the tools only touch our own KV store.
const READ_ONLY = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
};

/**
 * The factory: builds a brand-new MCP server and adds the tools to it.
 *
 * The handler below calls this for every request. A fresh server each time
 * means one caller's request can never mix with another's, and any copy of
 * the Worker can answer any request. The notes live in KV, not in here.
 */
function createServer(): McpServer {
	const server = new McpServer({ name: "learn-mcp-step-02", version: "1.0.0" });

	server.registerTool(
		"list_notes",
		{
			title: "List customer notes",
			// Each description says what the tool does, when to use it, and which
			// sibling to use instead, because the model picks from these words.
			description: `List the sales team's customer notes, newest first, as short summaries with ids. Use this to see recent notes, or to find a note's id. Returns up to ${PAGE_SIZE} notes per page, with only a preview of each; use get_note for one note's full text. A note created in the last minute may not be listed yet.`,
			inputSchema: z.object({
				cursor: z
					.string()
					.max(1000)
					.optional()
					.describe(
						"Leave out for the first page. For the next page, pass nextCursor from the last result",
					),
			}),
			outputSchema: z.object({
				notes: z.array(noteSummary),
				nextCursor: z.string().optional().describe("Only present when there are more notes"),
			}),
			annotations: READ_ONLY,
		},
		async ({ cursor }) =>
			orFailure(
				"The notes could not be listed. Call list_notes again without a cursor. If that fails too, tell the user the notes are unavailable right now.",
				async () => {
					const page = await listNotes(cursor);
					if (page.notes.length === 0 && cursor) {
						// Saying "there are no notes" here would be false: a wrong cursor
						// also gives an empty page.
						return failure(
							"There is nothing at this cursor. It may be wrong or out of date. Call list_notes without a cursor to start again from the first page.",
						);
					}
					if (page.notes.length === 0) return result("There are no notes yet.", page);

					const lines = page.notes.map(
						(n) => `- [${n.id}] ${n.customer} (${n.kind}, ${n.createdAt}): ${n.preview}`,
					);
					if (page.nextCursor) {
						lines.push(`More notes are available. nextCursor: ${page.nextCursor}`);
					}
					return result(lines.join("\n"), page);
				},
			),
	);

	server.registerTool(
		"get_note",
		{
			title: "Read one customer note",
			description:
				"Get the full text of one customer note by its id. Use this when the user wants to read a particular note or its details. If you don't have the id, find it with list_notes.",
			inputSchema: z.object({ id: noteId }),
			outputSchema: note,
			annotations: READ_ONLY,
		},
		async ({ id }) =>
			orFailure("The note could not be read just now. Wait a moment, then try once more.", async () => {
				const found = await findNote(id);
				if (!found) return noteNotFound(id);
				return result(
					`Note ${found.id}: ${found.customer} (${found.kind}, ${found.createdAt})\n\n${found.text}`,
					found,
				);
			}),
	);

	server.registerTool(
		"create_note",
		{
			title: "Save a customer note",
			description:
				"Save a new note about one customer. Use this when the user asks to note, save, log or remember something about a call, a visit, a message or other contact with a customer. It always adds a new note and can't change an existing one.",
			inputSchema: z.object({
				customer: z
					.string()
					.trim()
					.min(1)
					.max(80)
					.describe('The customer\'s business name, e.g. "Karachi Foods"'),
				kind: noteKind.describe(
					"How the contact happened: call (phone), visit (in person), message (WhatsApp, SMS or email), or other if none fits or the user didn't say",
				),
				text: z
					.string()
					.trim()
					.min(1)
					.max(2000)
					.describe('The note itself, e.g. "Spoke to Ali, wants a price list on Friday"'),
			}),
			outputSchema: noteSummary,
			annotations: {
				readOnlyHint: false,
				destructiveHint: false,
				// Calling it twice saves two notes, so a client shouldn't just retry.
				idempotentHint: false,
				openWorldHint: false,
			},
		},
		async (input) =>
			orFailure(
				// This tool isn't idempotent, so a blind retry could save the note twice.
				"The note may not have been saved. Check with list_notes before trying again, so that it isn't saved twice.",
				async () => {
					const saved = await saveNote(input);
					return result(`Saved note ${saved.id} about ${saved.customer}.`, saved);
				},
			),
	);

	server.registerTool(
		"delete_note",
		{
			title: "Delete a customer note",
			description:
				"Permanently delete one customer note by its id. It can't be undone. Use this only when the user asks to delete or remove a particular note. If you don't have the id, find it with list_notes.",
			inputSchema: z.object({ id: noteId }),
			outputSchema: z.object({ id: z.string(), customer: z.string() }),
			annotations: {
				readOnlyHint: false,
				destructiveHint: true,
				// Deleting twice leaves things as they were after the first time.
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ id }) =>
			orFailure(
				"The note may not have been deleted. It is safe to call delete_note again with the same id.",
				async () => {
					const removed = await removeNote(id);
					if (!removed) return noteNotFound(id);
					const { customer } = removed;
					return result(`Deleted note ${id} about ${customer}.`, { id, customer });
				},
			),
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
} satisfies ExportedHandler<Env>;
