# Bad design and good design: saving a note

Both tools are meant to save a note about a customer. The bad one is in `src/bad-create-note.ts` (never offered by the server), and the good one is `create_note` in `src/index.ts`.

A rep says: *"I just called Ali at Karachi Foods, he wants a price list on Friday. Save that."*

| | Bad: `handle_note` | Good: `create_note` | What it changes for the model |
|---|---|---|---|
| Name | "Handle" could mean save, read or delete | Says the action and the thing | It can match "save that" to the right tool |
| Description | None. Even "Handle the new note coming in." wouldn't say when to use it | Says what it does, when to use it, and that it can't change an old note | It knows when to pick this tool, and when not to |
| Input names | `people`, `others`, `numbers` | `customer`, `kind`, `text` | It knows where "Karachi Foods" goes |
| Required fields | None, so an empty call is accepted | All three | A half-finished call is refused |
| Limits | None | An enum for `kind`, and length limits | "phone call" is refused with the list of allowed values |
| Result | `ok` | The note's id and summary | It can read or delete that note later |
| Annotations | None | Not read-only, not destructive, not idempotent | The host can decide when to ask the user |

## Why the good version should be called correctly more often

The model never sees the code. It sees only the name, the description and the schema, so any gap there has to be filled with a guess. With `handle_note` it has to guess three times: whether this is the right tool, which field takes the customer, and whether the call worked. With `create_note` each answer is written down.

When the model does make a mistake, the bad tool hides it: an empty call still says `ok`, and the user believes that the note was saved. The good tool refuses the call and says what to fix.

This is reasoning from the two designs, not a measurement. The five test prompts in this step check the good version in Claude and ChatGPT.
