# Deliveries MCP server

A small local Model Context Protocol server, written in Node.js (ES modules),
that lets an agent query, add and remove deliveries stored in
`data/lliuraments.json` without editing the file by hand.

The only dependencies are the official
[`@modelcontextprotocol/sdk`](https://www.npmjs.com/package/@modelcontextprotocol/sdk)
and [`zod`](https://www.npmjs.com/package/zod).

## Data file

The server reads and writes `data/lliuraments.json` at the repository root.
The path is resolved from the location of `server.js` (using `import.meta.url`),
so the server works no matter which directory the MCP client launches it from.

The file structure is kept exactly as the web app expects:
`practices` (`id`, `title`, `dueDate`), `students` (`id`, `name`, `group`) and
`deliveries` (`studentId`, `practiceId`, `date`). Data is saved as JSON with
2-space indentation.

## Tools

| Tool | Parameters | Behavior |
| --- | --- | --- |
| `list_pending` | `group` (optional string) | Lists, for every student (or only students in the given group), the practices the student has not delivered yet. |
| `add_delivery` | `studentId` (integer), `practiceId` (integer), `date` (`YYYY-MM-DD`) | Adds the delivery to `deliveries` and saves the file. Returns an error without saving if the student or practice does not exist, the date is not a real date in `YYYY-MM-DD` format, or the student already delivered that practice. |
| `remove_delivery` | `studentId` (integer), `practiceId` (integer) | Removes that delivery from `deliveries` and saves the file. Returns an error if the delivery does not exist. |

Every error message explains what failed.

## Install and test

```sh
npm --prefix .agents/mcp/deliveries install
npm --prefix .agents/mcp/deliveries test
```

The tests use `node:test` and `node:assert` with sample data built inside the
test file. They exercise the exported pure functions (`listPending`,
`addDelivery`, `removeDelivery`, `isValidDate` and `serializeData`) and never
read or modify `data/lliuraments.json`.

## Register in OpenCode

The server is registered in the project `opencode.json` as a local MCP server:

```json
{
  "mcp": {
    "servers": {
      "deliveries": {
        "type": "local",
        "command": ["node", ".agents/mcp/deliveries/server.js"]
      }
    }
  }
}
```
