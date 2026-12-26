import { env, exports } from "cloudflare:workers";
import { beforeEach, expect, it, vi } from "vitest";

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

/** Calls one tool and returns its result. */
function callTool(name: string, args: Record<string, unknown> = {}) {
	return callMcp("tools/call", { name, arguments: args });
}

/** Saves a note through the tool and returns its id. */
async function createNote(customer: string, text = "Wants a price list on Friday") {
	const result = await callTool("create_note", { customer, kind: "call", text });
	return result.structuredContent.id as string;
}

// Tests use a local, simulated KV, never the real one. Start each one empty.
beforeEach(async () => {
	const { keys } = await env.NOTES.list();
	await Promise.all(keys.map((key) => env.NOTES.delete(key.name)));
});

it("lists the four notes tools", async () => {
	const { tools } = await callMcp("tools/list");
	const names = tools.map((tool: { name: string }) => tool.name);
	expect(names.sort()).toEqual(["create_note", "delete_note", "get_note", "list_notes"]);
});

it("tells the host which tools only read and which one destroys", async () => {
	const { tools } = await callMcp("tools/list");
	const hints = Object.fromEntries(
		tools.map((tool: { name: string; annotations: Record<string, boolean> }) => [
			tool.name,
			tool.annotations,
		]),
	);
	expect(hints.list_notes).toMatchObject({ readOnlyHint: true, idempotentHint: true });
	expect(hints.get_note).toMatchObject({ readOnlyHint: true, idempotentHint: true });
	expect(hints.create_note).toMatchObject({
		readOnlyHint: false,
		destructiveHint: false,
		idempotentHint: false,
	});
	expect(hints.delete_note).toMatchObject({
		readOnlyHint: false,
		destructiveHint: true,
		idempotentHint: true,
	});
});

it("saves a note and reads it back in a later request", async () => {
	const id = await createNote("Karachi Foods", "Spoke to Ali about prices");
	const result = await callTool("get_note", { id });
	expect(result.structuredContent).toMatchObject({
		id,
		customer: "Karachi Foods",
		kind: "call",
		text: "Spoke to Ali about prices",
	});
	// The readable text carries the same answer, for clients that use only that.
	expect(result.content[0].text).toContain("Spoke to Ali about prices");
});

it("lists a preview, not the full text", async () => {
	await createNote("Karachi Foods", "a".repeat(2000));
	const result = await callTool("list_notes");
	const [note] = result.structuredContent.notes;
	expect(note.customer).toBe("Karachi Foods");
	expect(note.text).toBeUndefined();
	expect(note.preview.length).toBeLessThan(100);
});

it("lists newest first, 20 to a page, and continues from the cursor", async () => {
	for (let i = 1; i <= 21; i++) {
		await createNote(`Customer ${i}`);
		// A new millisecond for each note, so that their order is certain.
		await new Promise((resolve) => setTimeout(resolve, 2));
	}

	const first = (await callTool("list_notes")).structuredContent;
	expect(first.notes).toHaveLength(20);
	expect(first.notes[0].customer).toBe("Customer 21");

	const second = (await callTool("list_notes", { cursor: first.nextCursor })).structuredContent;
	expect(second.notes.map((n: { customer: string }) => n.customer)).toEqual(["Customer 1"]);
	expect(second.nextCursor).toBeUndefined();
});

it("deletes only the note it was given", async () => {
	const keep = await createNote("Karachi Foods");
	const remove = await createNote("Lahore Traders");
	await callTool("delete_note", { id: remove });

	expect((await callTool("get_note", { id: remove })).isError).toBe(true);
	expect((await callTool("get_note", { id: keep })).isError).toBeFalsy();
});

it.each([
	["a kind that isn't in the enum", { customer: "Karachi Foods", kind: "fax", text: "Hi" }],
	["a missing customer", { kind: "call", text: "Hi" }],
	["an empty note", { customer: "Karachi Foods", kind: "call", text: "   " }],
	["a note that is too long", { customer: "Karachi Foods", kind: "call", text: "a".repeat(2001) }],
])("refuses %s and saves nothing", async (_reason, args) => {
	const result = await callTool("create_note", args);
	expect(result.isError).toBe(true);
	expect((await env.NOTES.list()).keys).toHaveLength(0);
});

it.each(["get_note", "delete_note"])("%s says how to find the right id", async (tool) => {
	const result = await callTool(tool, { id: "no-such-note" });
	expect(result.isError).toBe(true);
	expect(result.content[0].text).toContain("no-such-note");
	expect(result.content[0].text).toContain("list_notes");
});

it("doesn't claim there are no notes when the cursor is wrong", async () => {
	await createNote("Karachi Foods");
	const result = await callTool("list_notes", { cursor: "wrong" });
	expect(result.isError).toBe(true);
	expect(result.content[0].text).toContain("without a cursor");
});

it("says there are no notes yet when the store is empty", async () => {
	const result = await callTool("list_notes");
	expect(result.isError).toBeFalsy();
	expect(result.structuredContent.notes).toEqual([]);
});

it("gives advice, not internal details, when KV breaks", async () => {
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	const put = vi.spyOn(env.NOTES, "put").mockRejectedValue(new Error("secret internals"));
	try {
		const result = await callTool("create_note", {
			customer: "Karachi Foods",
			kind: "call",
			text: "Hi",
		});
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toContain("list_notes");
		expect(result.content[0].text).not.toContain("secret internals");
		// The details still reach us, in the logs.
		expect(log).toHaveBeenCalled();
	} finally {
		put.mockRestore();
		log.mockRestore();
	}
});

it("returns 404 for any other path", async () => {
	const response = await exports.default.fetch("http://localhost/");
	expect(response.status).toBe(404);
});

// 20 people save a note at the same moment, and each must get their own back.
it("keeps 20 callers separate", async () => {
	const names = Array.from({ length: 20 }, (_, i) => `Customer ${i + 1}`);
	const ids = await Promise.all(names.map((name) => createNote(name)));
	expect(new Set(ids).size).toBe(20);

	const results = await Promise.all(ids.map((id) => callTool("get_note", { id })));
	results.forEach((result, i) => {
		expect(result.structuredContent.customer).toBe(names[i]);
	});
});

// ---- Resources (step 03) ----

/** Reads a resource, returning the JSON-RPC result or error. */
async function readResource(uri: string) {
	const response = await exports.default.fetch("http://localhost/mcp", {
		method: "POST",
		headers: {
			Host: "localhost",
			"Content-Type": "application/json",
			Accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri } }),
	});
	const body = await response.text();
	const data = body.split("\n").find((line) => line.startsWith("data: {"));
	return JSON.parse(data ? data.slice("data: ".length) : body);
}

it("offers the note://{id} resource template", async () => {
	const { resourceTemplates } = await callMcp("resources/templates/list");
	expect(resourceTemplates.map((t: { uriTemplate: string }) => t.uriTemplate)).toEqual(["note://{id}"]);
});

it("lists a saved note as a resource and reads it back over MCP", async () => {
	const id = await createNote("Karachi Foods", "Spoke to Ali about prices");
	const { resources } = await callMcp("resources/list");
	expect(resources).toHaveLength(1);
	expect(resources[0]).toMatchObject({ uri: `note://${id}`, mimeType: "text/plain" });
	expect(resources[0].name).toContain("Karachi Foods");
	expect(resources[0].title).toContain("Karachi Foods");

	const { result } = await readResource(`note://${id}`);
	expect(result.contents[0].uri).toBe(`note://${id}`);
	expect(result.contents[0].text).toContain("Spoke to Ali about prices");
	expect(result.contents[0].text).toContain("Customer: Karachi Foods");
});

it("answers 'not found' for a note that doesn't exist", async () => {
	const { error } = await readResource("note://no-such-note");
	// -32602 is the code the 2026-07-28 spec uses for a resource that isn't there.
	expect(error.code).toBe(-32602);
	expect(error.message).toContain("note://no-such-note");
});

it("changes nothing when a resource is read", async () => {
	const id = await createNote("Karachi Foods");
	const before = await env.NOTES.get(`note:${id}`);
	await readResource(`note://${id}`);
	await readResource(`note://${id}`);
	expect(await env.NOTES.get(`note:${id}`)).toBe(before);
	expect((await env.NOTES.list()).keys).toHaveLength(1);
});

// ---- Prompt (step 03) ----

it("offers the summarize_notes prompt with an optional tag", async () => {
	const { prompts } = await callMcp("prompts/list");
	expect(prompts).toHaveLength(1);
	expect(prompts[0].name).toBe("summarize_notes");
	expect(prompts[0].arguments).toEqual([expect.objectContaining({ name: "tag", required: false })]);
});

it("builds a message that sends the model to the notes tools", async () => {
	const all = await callMcp("prompts/get", { name: "summarize_notes", arguments: {} });
	expect(all.messages[0].content.text).toContain("all the notes");
	expect(all.messages[0].content.text).toContain("list_notes");

	const visits = await callMcp("prompts/get", { name: "summarize_notes", arguments: { tag: "visit" } });
	expect(visits.messages[0].content.text).toContain('the "visit" notes');
});
