# Step 03 notes: Resources and Prompts

Live server: https://learn-mcp-step-03.asadhusnain.workers.dev/mcp
Route: Semester edition
Hours: in class 0 · at home 4 · total 4

## What I built and how to run it

The step 02 notes server, now reachable three ways. The four notes tools stay as they were, and two things are new:

- **A resource for every note**, at `note://{id}`. `resources/list` shows the 20 newest notes, `resources/read` returns one note as plain text, and a wrong id gets the protocol's "not found" error. Reading a resource never changes anything, because the app may read it at any time, and more than once.
- **One prompt, `summarize_notes`**, with an optional `tag` (`call`, `visit`, `message` or `other`). It returns a ready-made message that tells the model to read the notes with the tools and write a short summary by customer.

When `create_note` or `delete_note` changes the list, the server sends `notifications/resources/list_changed` to clients holding a `subscriptions/listen` stream open. The notice reaches only clients listening on the same copy of the Worker. That is fine here: a client that misses it sees the new note the next time it asks for the list. One bell for every copy needs a Durable Object (step 11).

**Run, test and deploy** (from this folder):

1. `npm install`
2. `npm run dev` to run it locally
3. `npm run typecheck` and `npm test` (23 tests, on a simulated KV)
4. `npm run deploy`

To watch the notification arrive, run `npm run dev`, hold a listen stream open with `demo/listen.json`, then create a note with `demo/create-note.json` from a second terminal.

There is no sign-in until step 04, so the server holds made-up notes only.

## My decisions

- I kept all four notes tools, because Claude and ChatGPT don't show resources or prompts yet, so the model still needs tools to reach the notes.
- I used the note's `kind` as the prompt's `tag`, so the notes didn't need a new field.

## Why prompts are rarely used, and how skills differ

MCP prompts are still in the spec and not deprecated, but few servers ship them. A prompt waits for the user to find it in a menu and pick it, and each client shows prompts differently, or not at all. So most users never see them.

A skill served over MCP (step 10) does the same job better:

| | Prompt | Skill over MCP |
|---|---|---|
| Who picks it | the user, from a menu | the model, when the task needs it |
| When it loads | only when the user starts it | when the model sees that the task matches the skill |
| Across clients | depends on each client's menu | read as a resource (`skill://`), so it works wherever resources and tools work |

## Tool, resource or prompt?

The rule I use: look at **who chooses** it. The model chooses tools, the app or the user attaches resources, and the user picks prompts from a menu.

| Feature | Kind | Why |
|---|---|---|
| `create_note` | Tool | It changes data, and the model decides when to save |
| `delete_note` | Tool | It destroys data, so it must be an action with `destructiveHint`, never a read |
| `list_notes` | Tool | The model needs it mid-answer, with a cursor it chooses |
| `get_note` | Tool | The model fetches one note by id when it needs the text |
| `note://{id}` | Resource | The rep attaches a note to the chat on purpose. Reading it changes nothing |
| `summarize_notes` | Prompt | A manager starts the weekly summary from the `/` menu |

The same note is reachable as a tool (`get_note`) and as a resource (`note://{id}`). That is on purpose: the data is the same, but the tool is for the model and the resource is for the user, and not every app shows resources yet.

**What should move or be added:**

- Nothing should move. Every feature is already the right kind.
- A search such as "notes that mention Karachi" would need a new **tool**, `search_notes`, because the model passes the word itself in the middle of an answer. A resource or a prompt can't do that. KV can't search inside text, so I'll leave it for step 08, where search by meaning comes with Neon and pgvector.

## Testing in Claude and ChatGPT

| Where | Tools | Resources (`note://`) | Prompt (`summarize_notes`) |
|---|---|---|---|
| claude.ai | ✅ `create_note` saved a note (`claude.png`) | ❌ not shown: the + menu only has an on/off switch for the connector | ❌ not in the `/` menu |
| ChatGPT | ✅ `list_notes` listed the notes (`chatgpt.png`) | ❌ not shown in the + menu | ❌ not in the `/` menu |
| MCP Inspector | ✅ | ✅ listed the notes and read one (`inspector-resource.png`) | ✅ built the message with `tag: call` (`inspector-prompt.png`) |

So in December 2026 neither Claude nor ChatGPT shows this server's resources or prompts to the user, while the Inspector shows both. That is why the notes tools stay: the same data must still reach the model through tools in every app.

## Practice

Practice: 1 D?, 2 A, 3 B, 4 C, 5 D, 6 A, 7 B?, 8 C, 9 D, 10 B?, 11 C, 12 B?, 13 A, 14 D?, 15 A (15/15; ? = answered after a hint)

## Reflection

- What I learned: the model picks tools, the app or user picks resources, and the user picks prompts. Reading a resource must never change data, because the app reads it on its own, many times.
- What was hard, and how I got past it: the difference between the app and the model. It cleared up when I saw that the app fills the 📎 menu, but the model only uses tools.
- What I will learn next on my own: how sign-in will check who owns a note (step 04).
