import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

// Resolve data/lliuraments.json from this file, not from process.cwd(),
// because MCP clients may launch the server from a different directory.
const DATA_FILE = fileURLToPath(
  new URL("../../../data/lliuraments.json", import.meta.url)
);

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Return true when value is a string with the format YYYY-MM-DD and
 * represents a real calendar date (for example, 2026-02-30 is rejected).
 */
export function isValidDate(value) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(2000, month - 1, day));
  date.setUTCFullYear(year);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Return the pending practices for each student, optionally limited to
 * students of one group. Expects the data object from data/lliuraments.json.
 */
export function listPending(data, group) {
  const delivered = new Set(
    data.deliveries.map(
      (delivery) => `${delivery.studentId}:${delivery.practiceId}`
    )
  );
  const students = group
    ? data.students.filter((student) => student.group === group)
    : data.students;

  return students.map((student) => ({
    studentId: student.id,
    name: student.name,
    group: student.group,
    pendingPractices: data.practices
      .filter(
        (practice) => !delivered.has(`${student.id}:${practice.id}`)
      )
      .map((practice) => ({
        practiceId: practice.id,
        title: practice.title,
        dueDate: practice.dueDate,
      })),
  }));
}

/**
 * Return a new data object with the delivery added. Throws a clear error
 * without changing the input when the student, practice, date or delivery
 * state is invalid.
 */
export function addDelivery(data, { studentId, practiceId, date }) {
  const student = data.students.find((item) => item.id === studentId);
  if (!student) {
    throw new Error(`Student with id ${studentId} does not exist.`);
  }
  const practice = data.practices.find((item) => item.id === practiceId);
  if (!practice) {
    throw new Error(`Practice with id ${practiceId} does not exist.`);
  }
  if (!isValidDate(date)) {
    throw new Error(
      `Invalid date "${date}": expected a real calendar date with the format YYYY-MM-DD.`
    );
  }
  const alreadyDelivered = data.deliveries.some(
    (delivery) =>
      delivery.studentId === studentId &&
      delivery.practiceId === practiceId
  );
  if (alreadyDelivered) {
    throw new Error(
      `Student ${studentId} has already delivered practice ${practiceId}.`
    );
  }
  return {
    ...data,
    deliveries: [...data.deliveries, { studentId, practiceId, date }],
  };
}

/**
 * Return a new data object without the matching delivery. Throws a clear
 * error without changing the input when the delivery does not exist.
 */
export function removeDelivery(data, { studentId, practiceId }) {
  const index = data.deliveries.findIndex(
    (delivery) =>
      delivery.studentId === studentId &&
      delivery.practiceId === practiceId
  );
  if (index === -1) {
    throw new Error(
      `Delivery for student ${studentId} and practice ${practiceId} does not exist.`
    );
  }
  return {
    ...data,
    deliveries: data.deliveries.filter((_, itemIndex) => itemIndex !== index),
  };
}

/**
 * Serialize the data object as JSON with 2-space indentation.
 */
export function serializeData(data) {
  return `${JSON.stringify(data, null, 2)}\n`;
}

async function readData() {
  const raw = await readFile(DATA_FILE, "utf8");
  return JSON.parse(raw);
}

async function writeData(data) {
  await writeFile(DATA_FILE, serializeData(data), "utf8");
}

function errorResult(error) {
  return {
    content: [
      {
        type: "text",
        text: error instanceof Error ? error.message : String(error),
      },
    ],
    isError: true,
  };
}

async function main() {
  const server = new McpServer({
    name: "deliveries",
    version: "1.0.0",
  });

  server.registerTool(
    "list_pending",
    {
      description:
        "List the practices each student has not delivered yet, optionally filtered by group.",
      inputSchema: {
        group: z
          .string()
          .optional()
          .describe("Optional group name; only students in this group are listed."),
      },
    },
    async ({ group }) => {
      try {
        const data = await readData();
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(listPending(data, group), null, 2),
            },
          ],
        };
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "add_delivery",
    {
      description:
        "Record that a student delivered a practice on a date and save the data file.",
      inputSchema: {
        studentId: z.number().int().describe("Student id."),
        practiceId: z.number().int().describe("Practice id."),
        date: z
          .string()
          .describe("Delivery date with the format YYYY-MM-DD."),
      },
    },
    async ({ studentId, practiceId, date }) => {
      try {
        const data = await readData();
        const updated = addDelivery(data, { studentId, practiceId, date });
        await writeData(updated);
        return {
          content: [
            {
              type: "text",
              text: `Added delivery: student ${studentId}, practice ${practiceId}, date ${date}.`,
            },
          ],
        };
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "remove_delivery",
    {
      description:
        "Remove a student's delivery of a practice and save the data file.",
      inputSchema: {
        studentId: z.number().int().describe("Student id."),
        practiceId: z.number().int().describe("Practice id."),
      },
    },
    async ({ studentId, practiceId }) => {
      try {
        const data = await readData();
        const updated = removeDelivery(data, { studentId, practiceId });
        await writeData(updated);
        return {
          content: [
            {
              type: "text",
              text: `Removed delivery: student ${studentId}, practice ${practiceId}.`,
            },
          ],
        };
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Deliveries MCP server listening on stdio");
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : null;
if (entryPath === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
