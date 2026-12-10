import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dataFile = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "data", "lliuraments.json");

function readData() {
  return JSON.parse(readFileSync(dataFile, "utf8"));
}

function normalizeText(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function findStudent(data, studentId) {
  return data.students.find((student) => student.id === studentId) ?? null;
}

function isValidStudentId(value) {
  return typeof value === "number" && Number.isInteger(value);
}

function toResult(practice) {
  return { id: practice.id, title: practice.title, dueDate: practice.dueDate };
}

/**
 * Finds a student by name, ignoring case and accents and accepting just the
 * first name. Returns the student or { error: "student not found" }.
 */
export function get_student_by_name(args = {}) {
  try {
    const { name } = args ?? {};

    if (typeof name !== "string" || name.trim() === "") {
      return { error: "name must be a non-empty string" };
    }

    const data = readData();
    const query = normalizeText(name);
    const student = data.students.find((candidate) => {
      const fullName = normalizeText(candidate.name);
      const firstName = fullName.split(/\s+/)[0];
      return fullName === query || firstName === query;
    });

    return student ?? { error: "student not found" };
  } catch (error) {
    return { error: error.message };
  }
}

/**
 * Counts the practices a student delivered on time, delivered late and never
 * delivered. Returns { studentId, delivered, late, pending }.
 */
export function get_student_summary(args = {}) {
  try {
    const { studentId } = args ?? {};

    if (!isValidStudentId(studentId)) {
      return { error: "studentId must be an integer" };
    }

    const data = readData();
    const student = findStudent(data, studentId);
    if (!student) {
      return { error: "student not found" };
    }

    const deliveryByPractice = new Map();
    for (const delivery of data.deliveries) {
      if (delivery.studentId === studentId && !deliveryByPractice.has(delivery.practiceId)) {
        deliveryByPractice.set(delivery.practiceId, delivery);
      }
    }

    let delivered = 0;
    let late = 0;
    let pending = 0;

    for (const practice of data.practices) {
      const delivery = deliveryByPractice.get(practice.id);

      if (!delivery) {
        pending += 1;
      } else if (delivery.date > practice.dueDate) {
        late += 1;
      } else {
        delivered += 1;
      }
    }

    return { studentId, delivered, late, pending };
  } catch (error) {
    return { error: error.message };
  }
}

/**
 * Lists the practices a student has not delivered yet.
 * Returns { studentId, practices: [{ id, title, dueDate }] }.
 */
export function get_pending_practices(args = {}) {
  try {
    const { studentId } = args ?? {};

    if (!isValidStudentId(studentId)) {
      return { error: "studentId must be an integer" };
    }

    const data = readData();
    const student = findStudent(data, studentId);
    if (!student) {
      return { error: "student not found" };
    }

    const deliveredIds = new Set(
      data.deliveries
        .filter((delivery) => delivery.studentId === studentId)
        .map((delivery) => delivery.practiceId),
    );

    const practices = data.practices
      .filter((practice) => !deliveredIds.has(practice.id))
      .map(toResult);

    return { studentId, practices };
  } catch (error) {
    return { error: error.message };
  }
}

export const TOOLS = {
  get_student_by_name,
  get_student_summary,
  get_pending_practices,
};

export const TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "get_student_by_name",
      description:
        "Use this when you need to find a student by name, for example before summarizing their practices or listing what they still owe. It ignores case, accents and accepts just the first name. Returns the student's id, name and group, or an error.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: {
            type: "string",
            description: "The student's full name or just their first name, for example \"Júlia\" or \"Júlia Puig\".",
          },
        },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_student_summary",
      description:
        "Use this to count how many practices a student delivered on time, delivered late and has not delivered yet. Call get_student_by_name first to obtain the studentId.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          studentId: {
            type: "integer",
            description: "The student's numeric id, obtained with get_student_by_name.",
          },
        },
        required: ["studentId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_pending_practices",
      description:
        "Use this to list the practices a student has not delivered yet, with their id, title and due date. Call get_student_by_name first to obtain the studentId.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {
          studentId: {
            type: "integer",
            description: "The student's numeric id, obtained with get_student_by_name.",
          },
        },
        required: ["studentId"],
      },
    },
  },
];
