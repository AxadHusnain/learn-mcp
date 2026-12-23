# Step 01 notes: Hello World: A Minimal Remote MCP Server on Cloudflare

Live server: https://learn-mcp-step-01.asadhusnain.workers.dev/mcp
Route: Semester edition 
Hours: in class 2 · at home 2 · total 4

## What I built and how to run it

A small remote MCP server on Cloudflare Workers with two tools:

- `greet` takes a required `name` and returns a greeting.
- `get_time` takes an optional `timezone` (UTC if left out) and returns the current time there. An unknown timezone gets a message that says how to fix it.

The handler is created once, when the Worker starts. It builds a new MCP server for every request, so nothing is kept in memory between requests.

**Run it locally** (from this folder):

1. `npm install`
2. `npm run dev`, and note the `Local:` address it prints, for example `http://localhost:5173/`.
3. In a second window, `npx @modelcontextprotocol/inspector@latest`. Add a server with the transport `streamable-http` and the local address plus `/mcp`.

**Test it:**

- `npm run typecheck` checks the TypeScript.
- `npm test` runs 7 tests: both tools are listed, `greet` works, `get_time` works with no timezone, with `Asia/Karachi` and with a wrong timezone, other paths return 404, and 20 people calling `greet` at the same moment each get their own name back.

**Deploy it:**

1. `npx cf auth login` (once, approved in the browser)
2. `npm run deploy`

The MCP URL is the address that the deploy prints, plus `/mcp`.

## Clients

- Claude: added as a custom connector with no sign-in. See `claude.png`.
- ChatGPT: added as a custom MCP server with no authentication. See `chatgpt.png`.

## A problem and its fix

The first test timed out at 5 seconds, Vitest's default limit, while the later tests took only milliseconds. The likely cause is the first request waiting for the server to start up. Setting `testTimeout` to 30 seconds in `vitest.config.ts` gives it enough time.

## My decisions


I decided to run the commands myself, so I feel more in control of the flow and learn better.

I increased testTimeout to 30 seconds because the first test took just over 5 seconds, Vitest's default limit, so it failed even though the code was fine. The extra time covers the server's slow first start.

## Practice

Practice: 1 B, 2 D, 3 A, 4 C?, 5 A, 6 C?, 7 D, 8 B, 9 B, 10 C, 11 D, 12 C, 13 A, 14 A, 15 A (12/15; wrong: 7, 8, 15; ? = answered after a hint)

## Reflection

- What I learned: the difference between input and output schemas, and how an MCP server is built and tested locally.
- What was hard, and how I got past it:the Inspector's interface was hard to navigate the first time, but after exploring it for a bit, with Claude's help, I got to know it better.
- What I will learn next on my own:How to write tool descriptions that help the model choose the right tool.
