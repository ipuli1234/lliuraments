import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SETTINGS_FILE = fileURLToPath(new URL("../cli/settings.env", import.meta.url));
const LOCAL_ENV_FILE = fileURLToPath(new URL("./local.env", import.meta.url));
const RESULTS_FILE = fileURLToPath(new URL("./results.json", import.meta.url));

const MISSING_KEY_MESSAGE =
  "Missing key: write your IETI key in cli/settings.env (OPENAI_API_KEY)";

const REQUEST_TIMEOUT_MS = 180_000;
const MAX_TOKENS = 1500;

const SPEED_PROMPT = "Write a story of about 200 words about a lighthouse keeper.";

const ACCURACY_QUESTIONS = [
  {
    prompt: "What is 17 times 23? Answer with the number only.",
    check: (text) => text.includes("391"),
  },
  {
    prompt:
      "A class has 28 students. Three quarters of them handed in the assignment, and 5 of those were late. How many handed it in on time? Answer with the number only.",
    check: (text) => text.includes("16"),
  },
  {
    prompt:
      "If March 14 is a Friday, what day of the week is March 31 of the same year? Answer with the day only.",
    check: (text) => text.toLowerCase().includes("monday"),
  },
];

class RequestError extends Error {}

function stripQuotes(value) {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function parseEnvFile(file) {
  if (!existsSync(file)) {
    return {};
  }

  const values = {};
  const content = readFileSync(file, "utf8").replace(/^\uFEFF/, "");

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
    const value = stripQuotes(line.slice(separator + 1).trim());
    if (key !== "") {
      values[key] = value;
    }
  }

  return values;
}

function buildModels() {
  const settings = parseEnvFile(SETTINGS_FILE);
  const baseUrl = settings.OPENAI_BASE_URL ?? "";
  const apiKey = settings.OPENAI_API_KEY ?? "";

  if (apiKey === "") {
    console.error(MISSING_KEY_MESSAGE);
    process.exitCode = 1;
    return null;
  }

  const models = [
    { model: "active-model", where: "course server", url: baseUrl, apiKey },
    { model: "deepseek-flash", where: "course server", url: baseUrl, apiKey },
  ];

  if (existsSync(LOCAL_ENV_FILE)) {
    const local = parseEnvFile(LOCAL_ENV_FILE);
    models.push({
      model: local.LOCAL_MODEL ?? "",
      where: local.LOCAL_WHERE ?? "",
      url: local.LOCAL_BASE_URL ?? "",
      apiKey: local.LOCAL_API_KEY ?? "",
    });
  }

  return models;
}

function isConnectionRefused(error) {
  if (!error || typeof error !== "object") {
    return false;
  }
  if (error.code === "ECONNREFUSED") {
    return true;
  }
  if (isConnectionRefused(error.cause)) {
    return true;
  }
  if (Array.isArray(error.errors) && error.errors.some(isConnectionRefused)) {
    return true;
  }
  return false;
}

function isAbortError(error) {
  return error?.name === "AbortError" || error?.cause?.name === "AbortError";
}

async function chatRequest(model, messages) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const startedAt = performance.now();

  try {
    const headers = { "Content-Type": "application/json" };
    if (model.apiKey !== "") {
      headers.Authorization = `Bearer ${model.apiKey}`;
    }

    const response = await fetch(model.url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: model.model,
        messages,
        stream: false,
        temperature: 0,
        max_tokens: MAX_TOKENS,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      await response.text().catch(() => {});
      throw new RequestError(`HTTP ${response.status}`);
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw new RequestError("invalid response");
    }

    const elapsedSeconds = (performance.now() - startedAt) / 1000;
    return { data, elapsedSeconds };
  } catch (error) {
    if (error instanceof RequestError) {
      throw error;
    }
    if (isAbortError(error)) {
      throw new RequestError("timeout");
    }
    if (isConnectionRefused(error)) {
      throw new RequestError("server not reachable");
    }
    const code = error?.cause?.code ?? error?.code;
    throw new RequestError(typeof code === "string" ? code : "request failed");
  } finally {
    clearTimeout(timer);
  }
}

function roundOneDecimal(value) {
  return Math.round(value * 10) / 10;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle];
  }
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

function stripThinkBlocks(content) {
  return content.replace(/<think>[\s\S]*?<\/think>/gi, "");
}

function completionTokens(data) {
  const tokens = data?.usage?.completion_tokens;
  if (typeof tokens !== "number" || !Number.isFinite(tokens)) {
    throw new RequestError("missing usage");
  }
  return tokens;
}

function answerContent(data) {
  if (!Array.isArray(data?.choices) || data.choices.length === 0) {
    throw new RequestError("invalid response");
  }
  const content = data.choices[0]?.message?.content;
  return typeof content === "string" ? content : "";
}

async function benchmarkModel(model) {
  const runs = [];
  let correct = 0;
  let error = null;

  for (let index = 0; index < 3; index += 1) {
    process.stdout.write(`[${model.model}] speed ${index + 1}/3 ... `);
    try {
      const { data, elapsedSeconds } = await chatRequest(model, [
        { role: "user", content: SPEED_PROMPT },
      ]);
      const tokens = completionTokens(data);
      const seconds = elapsedSeconds > 0 ? elapsedSeconds : 0.001;
      const tokensPerSecond = roundOneDecimal(tokens / seconds);
      runs.push(tokensPerSecond);
      console.log(`${tokensPerSecond.toFixed(1)} tokens/s`);
    } catch (requestError) {
      error = requestError.message;
      console.log(`error: ${error}`);
      break;
    }
  }

  if (error === null) {
    for (let index = 0; index < ACCURACY_QUESTIONS.length; index += 1) {
      const question = ACCURACY_QUESTIONS[index];
      process.stdout.write(
        `[${model.model}] accuracy ${index + 1}/${ACCURACY_QUESTIONS.length} ... `,
      );
      try {
        const { data } = await chatRequest(model, [
          { role: "user", content: question.prompt },
        ]);
        const answer = stripThinkBlocks(answerContent(data));
        if (question.check(answer)) {
          correct += 1;
          console.log("correct");
        } else {
          console.log("wrong");
        }
      } catch (requestError) {
        error = requestError.message;
        console.log(`error: ${error}`);
        break;
      }
    }
  }

  const tokensPerSecond =
    runs.length === 3 ? roundOneDecimal(median(runs)) : null;

  return {
    model: model.model,
    where: model.where,
    tokensPerSecond,
    runs,
    correct,
    total: ACCURACY_QUESTIONS.length,
    error,
  };
}

function printTable(results) {
  const headers = ["model", "where", "tokens per second", "correct", "error"];
  const rows = results.map((result) => [
    result.model,
    result.where,
    result.tokensPerSecond === null ? "-" : result.tokensPerSecond.toFixed(1),
    `${result.correct}/${result.total}`,
    result.error ?? "",
  ]);

  const widths = headers.map((header, column) =>
    Math.max(header.length, ...rows.map((row) => row[column].length)),
  );
  const formatRow = (cells) =>
    cells.map((cell, column) => cell.padEnd(widths[column])).join("  ");

  console.log("");
  console.log(formatRow(headers));
  console.log(widths.map((width) => "-".repeat(width)).join("  "));
  for (const row of rows) {
    console.log(formatRow(row));
  }
}

async function main() {
  const models = buildModels();
  if (models === null) {
    return;
  }
  const results = [];

  for (const model of models) {
    results.push(await benchmarkModel(model));
  }

  const output = {
    date: new Date().toISOString(),
    models: results,
  };

  writeFileSync(RESULTS_FILE, `${JSON.stringify(output, null, 2)}\n`, "utf8");
  printTable(results);
  console.log("\nResults saved to bench/results.json");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
