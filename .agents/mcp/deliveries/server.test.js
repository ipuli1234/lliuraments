import test from "node:test";
import assert from "node:assert/strict";
import {
  addDelivery,
  isValidDate,
  listPending,
  removeDelivery,
  serializeData,
} from "./server.js";

function sampleData() {
  return {
    practices: [
      { id: 1, title: "Practice one", dueDate: "2026-10-15" },
      { id: 2, title: "Practice two", dueDate: "2026-11-10" },
      { id: 3, title: "Practice three", dueDate: "2026-12-12" },
    ],
    students: [
      { id: 1, name: "Anna Puig", group: "1r BAT A" },
      { id: 2, name: "Marc Ferrer", group: "1r BAT A" },
      { id: 3, name: "Jordi Camps", group: "1r BAT B" },
    ],
    deliveries: [
      { studentId: 1, practiceId: 1, date: "2026-10-14" },
      { studentId: 2, practiceId: 1, date: "2026-10-15" },
      { studentId: 2, practiceId: 2, date: "2026-11-10" },
      { studentId: 2, practiceId: 3, date: "2026-12-01" },
    ],
  };
}

test("isValidDate accepts real dates in YYYY-MM-DD format", () => {
  assert.equal(isValidDate("2026-10-15"), true);
  assert.equal(isValidDate("2024-02-29"), true);
  assert.equal(isValidDate("2026-12-31"), true);
});

test("isValidDate rejects malformed or non-existent dates", () => {
  assert.equal(isValidDate("2026-02-30"), false);
  assert.equal(isValidDate("2026-13-01"), false);
  assert.equal(isValidDate("2026-00-10"), false);
  assert.equal(isValidDate("2026-1-5"), false);
  assert.equal(isValidDate("15/10/2026"), false);
  assert.equal(isValidDate("2026-10-15T00:00:00Z"), false);
  assert.equal(isValidDate(20261015), false);
});

test("listPending returns pending practices for every student", () => {
  const result = listPending(sampleData());
  assert.deepEqual(result, [
    {
      studentId: 1,
      name: "Anna Puig",
      group: "1r BAT A",
      pendingPractices: [
        { practiceId: 2, title: "Practice two", dueDate: "2026-11-10" },
        { practiceId: 3, title: "Practice three", dueDate: "2026-12-12" },
      ],
    },
    {
      studentId: 2,
      name: "Marc Ferrer",
      group: "1r BAT A",
      pendingPractices: [],
    },
    {
      studentId: 3,
      name: "Jordi Camps",
      group: "1r BAT B",
      pendingPractices: [
        { practiceId: 1, title: "Practice one", dueDate: "2026-10-15" },
        { practiceId: 2, title: "Practice two", dueDate: "2026-11-10" },
        { practiceId: 3, title: "Practice three", dueDate: "2026-12-12" },
      ],
    },
  ]);
});

test("listPending filters students by group", () => {
  const result = listPending(sampleData(), "1r BAT A");
  assert.deepEqual(
    result.map((student) => student.name),
    ["Anna Puig", "Marc Ferrer"]
  );
  assert.deepEqual(listPending(sampleData(), "Unknown group"), []);
});

test("addDelivery adds a delivery without mutating the input", () => {
  const data = sampleData();
  const updated = addDelivery(data, {
    studentId: 1,
    practiceId: 2,
    date: "2026-11-09",
  });

  assert.equal(data.deliveries.length, 4);
  assert.equal(updated.deliveries.length, 5);
  assert.deepEqual(updated.deliveries.at(-1), {
    studentId: 1,
    practiceId: 2,
    date: "2026-11-09",
  });
  assert.deepEqual(updated.students, data.students);
  assert.deepEqual(updated.practices, data.practices);
});

test("addDelivery rejects an unknown student", () => {
  const data = sampleData();
  assert.throws(
    () => addDelivery(data, { studentId: 99, practiceId: 1, date: "2026-10-15" }),
    /student with id 99 does not exist/i
  );
  assert.equal(data.deliveries.length, 4);
});

test("addDelivery rejects an unknown practice", () => {
  const data = sampleData();
  assert.throws(
    () => addDelivery(data, { studentId: 1, practiceId: 99, date: "2026-10-15" }),
    /practice with id 99 does not exist/i
  );
  assert.equal(data.deliveries.length, 4);
});

test("addDelivery rejects invalid dates", () => {
  const data = sampleData();
  for (const date of ["2026-02-30", "15/10/2026", "2026-13-01", ""]) {
    assert.throws(
      () => addDelivery(data, { studentId: 1, practiceId: 2, date }),
      /invalid date/i
    );
  }
  assert.equal(data.deliveries.length, 4);
});

test("addDelivery rejects a practice already delivered by the student", () => {
  const data = sampleData();
  assert.throws(
    () => addDelivery(data, { studentId: 2, practiceId: 1, date: "2026-10-16" }),
    /already delivered practice 1/i
  );
  assert.equal(data.deliveries.length, 4);
});

test("removeDelivery removes the matching delivery without mutating the input", () => {
  const data = sampleData();
  const updated = removeDelivery(data, { studentId: 2, practiceId: 3 });

  assert.equal(data.deliveries.length, 4);
  assert.equal(updated.deliveries.length, 3);
  assert.equal(
    updated.deliveries.some(
      (delivery) => delivery.studentId === 2 && delivery.practiceId === 3
    ),
    false
  );
});

test("removeDelivery rejects a delivery that does not exist", () => {
  const data = sampleData();
  assert.throws(
    () => removeDelivery(data, { studentId: 1, practiceId: 3 }),
    /delivery for student 1 and practice 3 does not exist/i
  );
  assert.equal(data.deliveries.length, 4);
});

test("serializeData uses JSON with 2-space indentation", () => {
  const text = serializeData(sampleData());
  assert.equal(text.endsWith("\n"), true);
  assert.match(text, /\n  "practices": \[\n    \{\n      "id": 1,/);
  assert.deepEqual(JSON.parse(text).deliveries.length, 4);
});
