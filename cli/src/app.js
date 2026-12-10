import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { callModel } from "./llm.js";
import { TOOLS } from "./tools.js";

const MAX_MODEL_CALLS = 5;

const settingsFile = resolve(dirname(fileURLToPath(import.meta.url)), "..", "settings.env");

const SYSTEM_MESSAGE = {
  role: "system",
  content:
    "You are an assistant for a teacher using a command-line tool about assignment deliveries. The user may write in Catalan, Spanish, or English. Always answer in the same language as the user. You cannot access the data directly. You can only request the available functions. Use function calling when you need information about students, their deliveries or their pending assignments. Never invent data.",
};

/**
 * Reads settings.env next to the cli/ folder and copies every VARIABLE=value
 * pair into process.env. Empty lines and lines starting with # are ignored,
 * and surrounding quotes are removed from values.
 */
export function loadEnvSettings() {
  const content = readFileSync(settingsFile, "utf8");

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (line === "" || line.startsWith("#")) {
      continue;
    }

    const separator = line.indexOf("=");
    if (separator === -1) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();

    if (value.length >= 2 && (value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    if (key) {
      process.env[key] = value;
    }
  }
}

function executeToolCall(toolCall) {
  const name = toolCall.function.name;
  const rawArguments = toolCall.function.arguments;

  console.log("TOOL CALL DETECTED");
  console.log(JSON.stringify({ name, arguments: rawArguments }, null, 2));

  let args;
  let parsed = true;
  try {
    args = JSON.parse(rawArguments);
  } catch {
    parsed = false;
  }

  let result;
  if (!parsed) {
    result = { error: "invalid JSON arguments" };
  } else if (typeof TOOLS[name] === "function") {
    result = TOOLS[name](args);
  } else {
    result = { error: "unknown function" };
  }

  console.log("FUNCTION EXECUTED");
  console.log(JSON.stringify(result, null, 2));

  return result;
}

loadEnvSettings();

console.log("Lliuraments CLI");

const userMessage = process.argv.slice(2).join(" ").trim();

if (userMessage === "") {
  console.log('Usage: npm start -- "question"');
  process.exit(0);
}

console.log("USER MESSAGE");
console.log(userMessage);

const messages = [
  SYSTEM_MESSAGE,
  { role: "user", content: userMessage },
];

let finished = false;

for (let call = 1; call <= MAX_MODEL_CALLS; call += 1) {
  const message = await callModel(messages);

  if (!message.tool_calls || message.tool_calls.length === 0) {
    finished = true;

    if (!message.content) {
      console.log(
        "EMPTY MODEL RESPONSE: no text and no tool calls. If FINISH REASON is length, raise MAX_TOKENS.",
      );
    } else {
      console.log("FINAL MODEL RESPONSE");
      console.log(message.content);
    }

    break;
  }

  messages.push(message);

  for (const toolCall of message.tool_calls) {
    const result = executeToolCall(toolCall);
    const toolMessage = {
      role: "tool",
      tool_call_id: toolCall.id,
      content: JSON.stringify(result),
    };

    messages.push(toolMessage);

    console.log("TOOL RESULT SENT BACK TO MODEL");
    console.log(JSON.stringify(toolMessage, null, 2));
  }
}

if (!finished) {
  console.log(`ERROR: maximum of ${MAX_MODEL_CALLS} model calls reached.`);
}
