# Step 02 notes: Designing Good Tools

Live server: https://learn-mcp-step-02.asadhusnain.workers.dev/mcp
Route: Semester edition
Hours: in class 0 · at home 3.5 · total 3.5

## What I built and how to run it

A notes server for Stockroom's sales reps, with four tools. The notes are stored in Workers KV (binding `NOTES`), not in the Worker's memory, because every copy of the Worker has its own memory and only KV is shared.

- `list_notes` returns short previews, newest first, 20 to a page, with a cursor for the next page.
- `get_note` returns one note's full text.
- `create_note` saves a note with a customer, a kind (`call`, `visit`, `message` or `other`) and the text.
- `delete_note` deletes one note for good.

Every tool returns text and structured content, has annotations, and answers a mistake with an error that says what to do next. `COMPARISON.md` compares `create_note` with a badly designed version, `src/bad-create-note.ts`.

**Run, test and deploy** (from this folder):

1. `npm install`
2. `npm run dev` to run it locally
3. `npm run typecheck` and `npm test` (17 tests, on a simulated KV)
4. `npm run deploy`

There is no sign-in until step 04, so the server holds made-up notes only.

## My decisions

- I chose `call`, `visit`, `message` and `other` for a note's kind, because the options don't overlap and "other" gives every note a place.
- I wrote the "note not found" error: it says the id is wrong and sends the model to `list_notes` for the right one, so the model isn't stuck.

## Testing tool selection

I used five prompts, worded as a user would and without naming a tool.

| # | Prompt | Tool expected | Claude | ChatGPT |
|---|---|---|---|---|
| 1 | I just called Ali at Karachi Foods. He wants a price list on Friday. Please save that. | `create_note` (call) | ✅ | ✅ |
| 2 | I visited Lahore Traders this morning. Keep a record that their freezer is broken. | `create_note` (visit) | ✅ | ✅ |
| 3 | What are our latest customer notes? | `list_notes` | ✅ | ✅ |
| 4 | Read me the full note about Karachi Foods. | `get_note` | ✅ | ✅ |
| 5 | The Lahore Traders note was a mistake. Get rid of it. | `delete_note` | ✅ | ✅ |

Did the app ask before deleting? Yes, both did. Claude asked in its written reply, and ChatGPT showed a popup.

Both apps saved the Karachi Foods call, so there are two notes about it. `create_note` is not idempotent: each call adds a new note.

## Practice

Practice: 1 B, 2 A?, 3 C, 4 D?, 5 A, 6 B, 7 D, 8 A, 9 C, 10 D, 11 A, 12 C?, 13 D, 14 C, 15 B (15/15; ? = answered after a hint)

## Reflection

- What I learned: the model picks a tool from its name, description and schema, not from its code. Worker memory isn't shared between copies, so data must live in a store like KV. Annotations are hints, not locks, so the real protection has to be in the server. Idempotent means that calling twice leaves the same result as calling once.
- What was hard, and how I got past it: the idempotent hint. Two examples cleared it up: pressing a lift button five times still brings one lift, but asking for "one more tea" five times brings five teas.
- What I will learn next on my own: when to use a resource instead of a tool.
