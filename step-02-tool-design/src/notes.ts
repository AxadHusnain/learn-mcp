import { env } from "cloudflare:workers";
import { z } from "zod";

// The storage half of the server: how a note looks, and how it is saved in and
// read from Workers KV. It knows nothing about MCP. The tools are in index.ts.

export const PAGE_SIZE = 20;
const PREVIEW_LENGTH = 60;

export const noteKind = z.enum(["call", "visit", "message", "other"]);

/** What list_notes returns: enough to recognise a note, without its full text. */
export const noteSummary = z.object({
	id: z.string(),
	customer: z.string(),
	kind: noteKind,
	createdAt: z.string().describe("When the note was written, in UTC, ISO 8601"),
	preview: z.string().describe("The first words of the note"),
});

/** What get_note returns: the whole note. */
export const note = noteSummary.omit({ preview: true }).extend({ text: z.string() });

export type NoteSummary = z.infer<typeof noteSummary>;
export type Note = z.infer<typeof note>;
export type NewNote = Pick<Note, "customer" | "kind" | "text">;

const PREFIX = "note:";

/**
 * KV lists keys in alphabetical order and can't sort any other way. Counting
 * down from a big number gives newer notes a smaller id, so they come first.
 * The random end keeps two notes written in the same millisecond apart.
 */
function newId(now: Date): string {
	const countdown = String(9_999_999_999_999 - now.getTime()).padStart(13, "0");
	return `${countdown}-${crypto.randomUUID().slice(0, 6)}`;
}

function toPreview(text: string): string {
	// Array.from splits by whole characters, so an emoji is never cut in half.
	const characters = Array.from(text.replace(/\s+/g, " "));
	return characters.length <= PREVIEW_LENGTH
		? characters.join("")
		: `${characters.slice(0, PREVIEW_LENGTH).join("")}…`;
}

/** Saves a note and returns its summary: the caller already has the text. */
export async function saveNote({ text, ...input }: NewNote): Promise<NoteSummary> {
	const now = new Date();
	const id = newId(now);
	const createdAt = now.toISOString();
	const metadata = { ...input, createdAt, preview: toPreview(text) };
	const full: Note = { id, ...input, createdAt, text };

	// The metadata comes back with list(), so a list of 20 notes takes one read
	// instead of 21. KV allows 1,024 bytes of it, so it holds only a preview.
	await env.NOTES.put(PREFIX + id, JSON.stringify(full), { metadata });
	return { id, ...metadata };
}

export async function findNote(id: string): Promise<Note | null> {
	const stored = await env.NOTES.get(PREFIX + id, "json");
	return stored === null ? null : note.parse(stored);
}

export async function listNotes(cursor?: string): Promise<{ notes: NoteSummary[]; nextCursor?: string }> {
	const page = await env.NOTES.list({ prefix: PREFIX, limit: PAGE_SIZE, cursor });
	return {
		notes: page.keys.map((key) =>
			noteSummary.parse({ id: key.name.slice(PREFIX.length), ...(key.metadata as object) }),
		),
		nextCursor: page.list_complete ? undefined : page.cursor,
	};
}

/** Returns the deleted note, or null if there was no note with that id. */
export async function removeNote(id: string): Promise<Note | null> {
	const existing = await findNote(id);
	if (existing) await env.NOTES.delete(PREFIX + id);
	return existing;
}
