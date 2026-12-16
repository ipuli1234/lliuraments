// Page code for the Lliuraments grid. Fetches data from the API and renders the
// grid. An empty cell offers a date picker and a "Desa" button that saves the
// delivery through POST /api/deliveries and redraws the grid from the response
// (no reload); a marked cell shows its status, its date and an "Esborra" button
// that asks for confirmation and then deletes the delivery with DELETE
// /api/deliveries/:studentId/:practiceId. Each student row offers "Edita" (an
// inline rename saved with PUT /api/students/:id) and "Esborra" (a confirmed
// DELETE /api/students/:id), the form at the bottom adds a student with POST
// /api/students, and each practice column header offers "Edita" (an inline edit
// saved with PUT /api/practices/:id) and "Esborra" (a confirmed DELETE
// /api/practices/:id), with a form at the bottom that adds a practice with POST
// /api/practices. The "Filtra per nom" field filters the loaded rows in the
// browser with no request. Every redraw uses the data object the server
// answers. All dynamic text is inserted with textContent (never innerHTML) so
// data can never inject markup.

import {
  cellStatus,
  filterStudents,
  practiceStats,
  renderCellText,
  studentTotals,
} from './lliuraments.js';

const gridSection = document.getElementById('grid');

// The part of the grid section that is redrawn (the filter field above it is
// static, so it never loses focus or its text).
const gridBody = document.getElementById('grid-body');

// The "Filtra per nom" field: filters the loaded rows in the browser, with no
// reload and no request.
const filterInput = document.getElementById('student-filter');

// The confirmation dialog, its title, its message line and its two buttons (see
// index.html). It is opened with showModal() so the browser traps the focus
// inside it and Esc cancels it, without any native confirm() dialog.
const confirmDialog = document.getElementById('confirm-dialog');
const confirmTitle = document.getElementById('confirm-dialog-title');
const confirmMessage = document.getElementById('confirm-dialog-message');
const confirmButton = confirmDialog.querySelector('[data-choice="confirm"]');
const cancelButton = confirmDialog.querySelector('[data-choice="cancel"]');

// The "Nou alumne" form and its feedback line at the bottom of the page.
const studentForm = document.getElementById('student-form');
const studentNameInput = document.getElementById('student-name');
const studentGroupInput = document.getElementById('student-group');
const studentFormMessage = document.getElementById('student-form-message');

// The "Nova pràctica" form and its feedback line, at the bottom of the page.
const practiceForm = document.getElementById('practice-form');
const practiceTitleInput = document.getElementById('practice-title');
const practiceDueInput = document.getElementById('practice-due');
const practiceFormMessage = document.getElementById('practice-form-message');

// The data currently shown, so a failed save can redraw the same grid (with an
// error message) instead of blanking the page.
let currentData = null;

// The student whose name is being edited in place, or null. Kept here (not in
// the DOM) so a redraw still draws that row as an editable field.
let editingStudentId = null;

// The practice whose title and deadline are being edited in place, or null.
let editingPracticeId = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Format a YYYY-MM-DD string as DD/MM/AAAA (display only; never a stored value).
function formatDate(iso) {
  if (typeof iso !== 'string' || iso.length < 10) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

// Today's UTC calendar day as "YYYY-MM-DD", the day practiceStats counts the
// days remaining from. Read in UTC so the count never depends on the local zone.
function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

const STATUS_CLASS = {
  'on-time': 'badge badge--on-time',
  late: 'badge badge--late',
  pending: 'badge badge--pending',
};

// An empty cell: its pending badge plus a labelled date picker and a "Desa"
// button, wrapped in a form so the whole cell submits as one action. The student
// and practice ids ride on the form so the submit handler knows which cell was
// saved. The badge keeps every cell showing its status text (here "Pendent").
function buildEmptyCell(student, practice) {
  const cell = document.createElement('td');
  cell.dataset.label = practice.title;

  const content = el('div', 'cell__content');
  content.append(el('span', 'badge badge--pending', renderCellText('pending')));

  const form = document.createElement('form');
  form.className = 'cell__form';
  form.dataset.studentId = String(student.id);
  form.dataset.practiceId = String(practice.id);

  const label = el('label', 'visually-hidden', 'Data de lliurament');
  const inputId = `date-${student.id}-${practice.id}`;
  label.htmlFor = inputId;

  const input = document.createElement('input');
  input.type = 'date';
  input.name = 'date';
  input.id = inputId;
  input.required = true;

  const button = el('button', 'cell__save', 'Desa');
  button.type = 'submit';

  form.append(label, input, button);
  content.append(form);
  cell.append(content);
  return cell;
}

// A marked cell: its status text and its date, plus an "Esborra" button that
// asks for confirmation before undoing the delivery.
function buildMarkedCell(data, student, practice) {
  const cell = document.createElement('td');
  cell.dataset.label = practice.title;

  const status = cellStatus(data, student.id, practice.id);
  const content = el('div', 'cell__content');
  content.append(el('span', STATUS_CLASS[status] || 'badge', renderCellText(status)));

  const delivery = (data.deliveries || []).find(
    (entry) => entry.studentId === student.id && entry.practiceId === practice.id,
  );
  const date = delivery ? formatDate(delivery.date) : '';
  if (date) content.append(el('span', 'cell__date', date));

  const undo = el('button', 'cell__undo', 'Esborra');
  undo.type = 'button';
  undo.dataset.studentId = String(student.id);
  undo.dataset.practiceId = String(practice.id);
  content.append(undo);

  cell.append(content);
  return cell;
}

// The last cell of a student row: the student's delivered / late / pending
// totals across every practice, as the same colour-coded badges as the cells,
// always carrying their number so colour is never the only cue.
function buildTotalsCell(data, student) {
  const cell = document.createElement('td');
  cell.className = 'total-col';
  cell.dataset.label = 'Total';

  const totals = studentTotals(data, student.id);
  const list = el('div', 'total-col__list');
  list.append(
    el('span', 'badge badge--on-time', `${renderCellText('on-time')}: ${totals.delivered}`),
    el('span', 'badge badge--late', `${renderCellText('late')}: ${totals.late}`),
    el('span', 'badge badge--pending', `${renderCellText('pending')}: ${totals.pending}`),
  );
  cell.append(list);
  return cell;
}

// A small text-only button of a student row: plain, or red for a delete. It
// carries its `data-action` (handled by one delegated click listener) and the
// student id it applies to; a submit button carries neither.
function studentButton(text, { action, studentId, danger = false, submit = false } = {}) {
  const button = el(
    'button',
    danger ? 'student-action student-action--danger' : 'student-action',
    text,
  );
  button.type = submit ? 'submit' : 'button';
  if (action) button.dataset.action = action;
  if (studentId !== undefined) button.dataset.studentId = String(studentId);
  return button;
}

// The inline rename form shown in place of a student's name: a labelled name
// field plus "Desa" and "Cancel·la". The whole form submits as one action and
// carries the student id, so the submit handler knows which row was saved.
function buildStudentEditForm(student) {
  const form = document.createElement('form');
  form.className = 'student-edit';
  form.dataset.studentId = String(student.id);

  const label = el('label', 'visually-hidden', 'Nom de l\'alumne');
  const inputId = `edit-student-${student.id}`;
  label.htmlFor = inputId;

  const input = document.createElement('input');
  input.type = 'text';
  input.id = inputId;
  input.name = 'name';
  input.value = student.name;
  input.className = 'student-edit__input';
  input.autocomplete = 'off';
  input.required = true;

  form.append(
    label,
    input,
    studentButton('Desa', { submit: true }),
    studentButton('Cancel·la', { action: 'cancel-edit' }),
  );
  return form;
}

// The name cell of a student row: the name and its actions ("Edita" and
// "Esborra") on one line, with the group below; while that student is being
// edited it shows the inline rename form instead.
function buildStudentCell(student) {
  const cell = document.createElement('th');
  cell.scope = 'row';
  cell.className = 'student-col';

  if (editingStudentId === student.id) {
    cell.append(buildStudentEditForm(student));
  } else {
    const head = el('div', 'student-col__head');
    head.append(el('span', 'student-col__name', student.name));
    head.append(studentButton('Edita', { action: 'edit-student', studentId: student.id }));
    head.append(
      studentButton('Esborra', { action: 'delete-student', studentId: student.id, danger: true }),
    );
    cell.append(head);
  }

  if (student.group) cell.append(el('span', 'student-col__group', student.group));
  return cell;
}

// A small text-only button of a practice header: plain, or red for a delete. It
// carries its `data-action` (handled by the delegated click listener) and the
// practice id it applies to; a submit button carries neither.
function practiceButton(text, { action, practiceId, danger = false, submit = false } = {}) {
  const button = el(
    'button',
    danger ? 'practice-action practice-action--danger' : 'practice-action',
    text,
  );
  button.type = submit ? 'submit' : 'button';
  if (action) button.dataset.action = action;
  if (practiceId !== undefined) button.dataset.practiceId = String(practiceId);
  return button;
}

// The inline edit form shown in place of a practice's title and deadline: a
// labelled title field, a labelled date field plus "Desa" and "Cancel·la". The
// whole form submits as one action and carries the practice id, so the submit
// handler knows which practice was saved.
function buildPracticeEditForm(practice) {
  const form = document.createElement('form');
  form.className = 'practice-edit';
  form.dataset.practiceId = String(practice.id);

  const titleLabel = el('label', 'visually-hidden', 'Títol');
  const titleId = `edit-practice-title-${practice.id}`;
  titleLabel.htmlFor = titleId;

  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.id = titleId;
  titleInput.name = 'title';
  titleInput.value = practice.title;
  titleInput.className = 'practice-edit__input';
  titleInput.autocomplete = 'off';
  titleInput.required = true;

  const dueLabel = el('label', 'visually-hidden', 'Data límit');
  const dueId = `edit-practice-due-${practice.id}`;
  dueLabel.htmlFor = dueId;

  const dueInput = document.createElement('input');
  dueInput.type = 'date';
  dueInput.id = dueId;
  dueInput.name = 'dueDate';
  dueInput.value = practice.dueDate || '';
  dueInput.className = 'practice-edit__input';
  dueInput.required = true;

  const actions = el('div', 'practice-edit__actions');
  actions.append(
    practiceButton('Desa', { submit: true }),
    practiceButton('Cancel·la', { action: 'cancel-practice-edit' }),
  );

  form.append(titleLabel, titleInput, dueLabel, dueInput, actions);
  return form;
}

// The header cell of a practice column: the title, then the deadline, then the
// column's figures (the share of students that delivered and the days left, or
// "Terminada"), and last the practice's actions ("Edita" and "Esborra"); while
// that practice is being edited it shows the inline edit form instead.
function buildPracticeHeader(data, practice) {
  const th = document.createElement('th');
  th.scope = 'col';
  th.className = 'practice-col';

  if (editingPracticeId === practice.id) {
    th.append(buildPracticeEditForm(practice));
    return th;
  }

  th.append(el('span', 'practice-col__title', practice.title));

  const due = formatDate(practice.dueDate);
  if (due) th.append(el('span', 'practice-col__due', `Lliurament: ${due}`));

  const { percentage, daysRemaining } = practiceStats(data, practice.id, todayIso());
  const stats = el('div', 'practice-col__stats');
  stats.append(el('span', 'practice-col__percent', `Lliurades: ${percentage}%`));
  stats.append(
    el(
      'span',
      daysRemaining > 0 ? 'practice-col__days' : 'practice-col__days practice-col__days--done',
      daysRemaining > 0 ? `Queden ${daysRemaining} dies` : 'Terminada',
    ),
  );
  th.append(stats);

  const actions = el('div', 'practice-col__actions');
  actions.append(practiceButton('Edita', { action: 'edit-practice', practiceId: practice.id }));
  actions.append(
    practiceButton('Esborra', {
      action: 'delete-practice',
      practiceId: practice.id,
      danger: true,
    }),
  );
  th.append(actions);
  return th;
}

// Build the whole grid table from the data object returned by the API,
// showing only the student rows that match `query`. The practice headers, their
// statistics and each row's totals are still derived from the whole data
// object, so the filter only hides rows.
function buildGrid(data, query = '') {
  const { practices = [], students = [] } = data || {};

  // Without students or practices there is nothing to draw: say so instead of
  // leaving an empty area where the grid should be.
  if (practices.length === 0 || students.length === 0) return null;

  const visibleStudents = filterStudents(students, query);
  if (visibleStudents.length === 0) return null;

  const scroll = el('div', 'grid-scroll');
  const table = el('table', 'grid');

  const headRow = document.createElement('tr');
  const corner = document.createElement('th');
  corner.scope = 'col';
  corner.className = 'corner';
  corner.textContent = 'Alumne';
  headRow.append(corner);
  for (const practice of practices) {
    headRow.append(buildPracticeHeader(data, practice));
  }
  // The summary column, always last: the header text is exactly "Total".
  const totalHead = document.createElement('th');
  totalHead.scope = 'col';
  totalHead.className = 'total-col';
  totalHead.textContent = 'Total';
  headRow.append(totalHead);
  const thead = document.createElement('thead');
  thead.append(headRow);
  table.append(thead);

  const tbody = document.createElement('tbody');
  for (const student of visibleStudents) {
    const row = document.createElement('tr');

    const nameCell = buildStudentCell(student);
    row.append(nameCell);

    for (const practice of practices) {
      const delivery = (data.deliveries || []).find(
        (entry) => entry.studentId === student.id && entry.practiceId === practice.id,
      );
      // A cell with a delivery is locked (status + date only); an empty one
      // offers the date picker and the Desa button.
      row.append(delivery ? buildMarkedCell(data, student, practice) : buildEmptyCell(student, practice));
    }
    row.append(buildTotalsCell(data, student));
    tbody.append(row);
  }
  table.append(tbody);

  scroll.append(table);
  return scroll;
}

// A message line (loading, empty or error state). The error variant is styled so
// a failure is not mistaken for a neutral message.
function statusMessage(text, { error = false } = {}) {
  const message = el('p', error ? 'grid__status grid__status--error' : 'grid__status');
  message.setAttribute('role', 'status');
  message.textContent = text;
  return message;
}

// Replace the grid area with a single message (loading, empty or error state).
function showMessage(text, options) {
  gridBody.replaceChildren(statusMessage(text, options));
}

// A message-only state that also marks the section as no longer busy.
function showStatus(text) {
  gridSection.setAttribute('aria-busy', 'false');
  showMessage(text);
}

// Redraw the grid from a data object, reapplying the filter text currently in
// the field. When `error` is a non-empty string the grid stays visible and the
// message sits above it, so a failed request never blanks the page; `notice` is
// a neutral confirmation shown in the same place.
function renderGrid(data, error, notice) {
  currentData = data;
  const query = filterInput.value;
  const grid = buildGrid(data, query);
  gridSection.setAttribute('aria-busy', 'false');
  const feedback = error
    ? statusMessage(error, { error: true })
    : notice
      ? statusMessage(notice)
      : null;
  if (grid) {
    gridBody.replaceChildren(...(feedback ? [feedback, grid] : [grid]));
    return;
  }

  // No table: either there is nothing to show at all, or the filter has hidden
  // every student. Say which one in a clear message.
  const practices = (data && data.practices) || [];
  const students = (data && data.students) || [];
  const noMatches =
    practices.length > 0 &&
    students.length > 0 &&
    query.trim() !== '' &&
    filterStudents(students, query).length === 0;
  const message = statusMessage(
    noMatches ? 'Cap alumne coincideix amb el filtre' : 'No hi ha dades per mostrar',
  );
  gridBody.replaceChildren(...(feedback ? [feedback, message] : [message]));
}

async function loadGrid() {
  gridSection.setAttribute('aria-busy', 'true');
  showMessage('Carregant…');
  let response;
  try {
    response = await fetch('/api/data', { cache: 'no-store' });
  } catch {
    showStatus('No s\'han pogut carregar les dades');
    return;
  }
  if (!response.ok) {
    showStatus('No s\'han pogut carregar les dades');
    return;
  }
  let data;
  try {
    data = await response.json();
  } catch {
    showStatus('No s\'han pogut carregar les dades');
    return;
  }
  renderGrid(data);
}

// Save one delivery, then redraw the grid from the server response (no reload).
// On any failure the grid stays visible and the error message from the response
// appears above it, or a generic one when the response carries none.
async function handleSave(event) {
  const form = event.target;
  if (!form || !form.classList.contains('cell__form')) return;
  event.preventDefault();

  const studentId = Number(form.dataset.studentId);
  const practiceId = Number(form.dataset.practiceId);
  const date = form.querySelector('input[type="date"]').value;

  const button = form.querySelector('button');
  if (button) button.disabled = true;

  let response;
  try {
    response = await fetch('/api/deliveries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ studentId, practiceId, date }),
    });
  } catch {
    renderGrid(currentData, 'No s\'ha pogut desar la entrega');
    return;
  }

  if (!response.ok) {
    let message = 'No s\'ha pogut desar la entrega';
    try {
      const body = await response.json();
      if (body && typeof body.error === 'string' && body.error.length > 0) message = body.error;
    } catch {
      // No JSON body: keep the generic message.
    }
    renderGrid(currentData, message);
    return;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    renderGrid(currentData, 'No s\'ha pogut desar la entrega');
    return;
  }

  renderGrid(data);
}

// Ask for confirmation in the modal dialog, letting the caller await a boolean:
// true only when "Confirma" was pressed. "Cancel·la" and Esc resolve false and
// change nothing. The title and the message are plain text filled in by the
// caller (the title names the action, the message the affected student).
function askConfirmation(title, message) {
  confirmTitle.textContent = title;
  confirmMessage.textContent = message;
  return new Promise((resolve) => {
    let confirmed = false;

    function onConfirm() {
      confirmed = true;
      confirmDialog.close();
    }
    function onCancel() {
      confirmDialog.close();
    }
    function onClose() {
      confirmButton.removeEventListener('click', onConfirm);
      cancelButton.removeEventListener('click', onCancel);
      resolve(confirmed);
    }

    confirmButton.addEventListener('click', onConfirm);
    cancelButton.addEventListener('click', onCancel);
    // The dialog closes itself on Esc (its native "cancel" behaviour), so the
    // close event is the single place where the answer is resolved.
    confirmDialog.addEventListener('close', onClose, { once: true });
    confirmDialog.showModal();
  });
}

// The sentence shown in the confirmation dialog, naming the student and the
// practice of the cell when the data currently shown has them.
function describeUndo(studentId, practiceId) {
  const students = (currentData && currentData.students) || [];
  const practices = (currentData && currentData.practices) || [];
  const student = students.find((entry) => entry.id === studentId);
  const practice = practices.find((entry) => entry.id === practiceId);
  if (!student || !practice) return 'Aquesta entrega s\'esborrarà definitivament.';
  return `S'esborrarà l'entrega de ${student.name} a ${practice.title}. Aquesta acció no es pot desfer.`;
}

// Undo one delivery after the teacher confirms it, then redraw the grid from
// the server response (no reload). On any failure the grid stays visible and
// the error message from the response appears above it, or a generic one when
// the response carries none.
async function handleUndo(button) {
  const studentId = Number(button.dataset.studentId);
  const practiceId = Number(button.dataset.practiceId);

  const confirmed = await askConfirmation('Esborrar la entrega?', describeUndo(studentId, practiceId));
  if (!confirmed) return;

  button.disabled = true;

  let response;
  try {
    response = await fetch(`/api/deliveries/${studentId}/${practiceId}`, {
      method: 'DELETE',
      cache: 'no-store',
    });
  } catch {
    renderGrid(currentData, 'No s\'ha pogut esborrar l\'entrega');
    return;
  }

  if (!response.ok) {
    let message = 'No s\'ha pogut esborrar l\'entrega';
    try {
      const body = await response.json();
      if (body && typeof body.error === 'string' && body.error.length > 0) message = body.error;
    } catch {
      // No JSON body: keep the generic message.
    }
    renderGrid(currentData, message);
    return;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    renderGrid(currentData, 'No s\'ha pogut esborrar l\'entrega');
    return;
  }

  renderGrid(data, undefined, 'S\'ha esborrat l\'entrega');
}

// Show a message under the "Nou alumne" form, red when it reports a failure.
function setStudentFormMessage(text, { error = false } = {}) {
  studentFormMessage.textContent = text;
  studentFormMessage.classList.toggle('form__message--error', error);
}

// The `error` message of a failed API response, or the given fallback when the
// response carries none (or no JSON at all), so a failure is never left unshown.
async function errorMessageFrom(response, fallback) {
  try {
    const body = await response.json();
    if (body && typeof body.error === 'string' && body.error.length > 0) return body.error;
  } catch {
    // No JSON body: keep the fallback.
  }
  return fallback;
}

// The student with this id in the data currently shown, or undefined.
function findCurrentStudent(studentId) {
  const students = (currentData && currentData.students) || [];
  return students.find((student) => student.id === studentId);
}

// Turn one student's name into an editable field (every other row stays as it
// is) and put the focus in that field, so the rename works with the keyboard.
function startEdit(studentId) {
  editingStudentId = studentId;
  renderGrid(currentData);
  const input = document.getElementById(`edit-student-${studentId}`);
  if (input) {
    input.focus();
    input.select();
  }
}

// Leave the inline rename without changing anything.
function cancelEdit() {
  editingStudentId = null;
  renderGrid(currentData);
}

// Save a renamed student with PUT /api/students/:id, then redraw the grid from
// the server response (no reload). A failure keeps the grid visible and shows
// the error message from the response, or a generic one when there is none.
async function handleRename(event) {
  const form = event.target;
  if (!form || !form.classList.contains('student-edit')) return;
  event.preventDefault();

  const studentId = Number(form.dataset.studentId);
  const name = form.querySelector('input[name="name"]').value;
  const button = form.querySelector('button[type="submit"]');
  if (button) button.disabled = true;

  let response;
  try {
    response = await fetch(`/api/students/${studentId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ name }),
    });
  } catch {
    editingStudentId = null;
    renderGrid(currentData, 'No s\'han pogut desar els canvis');
    return;
  }

  if (!response.ok) {
    const message = await errorMessageFrom(response, 'No s\'han pogut desar els canvis');
    editingStudentId = null;
    renderGrid(currentData, message);
    return;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    editingStudentId = null;
    renderGrid(currentData, 'No s\'han pogut desar els canvis');
    return;
  }

  editingStudentId = null;
  renderGrid(data, undefined, 'Canvis desats');
}

// The sentence of the delete confirmation, naming the student when known.
function describeDelete(student) {
  if (!student) return 'Aquest alumne i totes les seves entregues s\'esborraran definitivament.';
  return `S'esborrarà ${student.name} i totes les seves entregues. Aquesta acció no es pot desfer.`;
}

// Delete a student (and, in the same cascade, their deliveries) once the
// teacher confirms it, then redraw the grid from the server response.
async function handleDelete(button) {
  const studentId = Number(button.dataset.studentId);
  const student = findCurrentStudent(studentId);

  const confirmed = await askConfirmation('Esborrar l\'alumne?', describeDelete(student));
  if (!confirmed) return;

  button.disabled = true;

  let response;
  try {
    response = await fetch(`/api/students/${studentId}`, { method: 'DELETE', cache: 'no-store' });
  } catch {
    renderGrid(currentData, 'No s\'han pogut desar els canvis');
    return;
  }

  if (!response.ok) {
    const message = await errorMessageFrom(response, 'No s\'han pogut desar els canvis');
    renderGrid(currentData, message);
    return;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    renderGrid(currentData, 'No s\'han pogut desar els canvis');
    return;
  }

  editingStudentId = null;
  renderGrid(data, undefined, 'Alumne esborrat');
}

// Add the student typed in the "Nou alumne" form with POST /api/students, then
// redraw the grid from the server response (no reload) so the new row appears.
// A failure keeps the grid visible and shows the error under the form.
async function handleAddStudent(event) {
  event.preventDefault();

  // A new attempt starts from a clean feedback line.
  setStudentFormMessage('');

  const button = studentForm.querySelector('button[type="submit"]');
  if (button) button.disabled = true;

  try {
    const name = studentNameInput.value;
    const group = studentGroupInput.value;

    let response;
    try {
      response = await fetch('/api/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ name, group }),
      });
    } catch {
      setStudentFormMessage('No s\'han pogut desar els canvis', { error: true });
      return;
    }

    if (!response.ok) {
      const message = await errorMessageFrom(response, 'No s\'han pogut desar els canvis');
      setStudentFormMessage(message, { error: true });
      return;
    }

    let data;
    try {
      data = await response.json();
    } catch {
      setStudentFormMessage('No s\'han pogut desar els canvis', { error: true });
      return;
    }

    // The student is added: clear the form and redraw the grid from the response.
    studentForm.reset();
    editingStudentId = null;
    renderGrid(data);
    setStudentFormMessage('Alumne afegit');
    studentNameInput.focus();
  } finally {
    if (button) button.disabled = false;
  }
}

// Show a message under the "Nova pràctica" form, red when it reports a failure.
function setPracticeFormMessage(text, { error = false } = {}) {
  practiceFormMessage.textContent = text;
  practiceFormMessage.classList.toggle('form__message--error', error);
}

// The practice with this id in the data currently shown, or undefined.
function findCurrentPractice(practiceId) {
  const practices = (currentData && currentData.practices) || [];
  return practices.find((practice) => practice.id === practiceId);
}

// Turn one practice's title and deadline into editable fields (every other
// column stays as it is) and put the focus in the title field, so the edit works
// with the keyboard.
function startPracticeEdit(practiceId) {
  editingPracticeId = practiceId;
  renderGrid(currentData);
  const input = document.getElementById(`edit-practice-title-${practiceId}`);
  if (input) {
    input.focus();
    input.select();
  }
}

// Leave the inline practice edit without changing anything.
function cancelPracticeEdit() {
  editingPracticeId = null;
  renderGrid(currentData);
}

// Save an edited practice with PUT /api/practices/:id, then redraw the grid from
// the server response (no reload). A failure keeps the grid visible and shows
// the error message from the response, or a generic one when there is none.
async function handleRenamePractice(event) {
  const form = event.target;
  if (!form || !form.classList.contains('practice-edit')) return;
  event.preventDefault();

  const practiceId = Number(form.dataset.practiceId);
  const title = form.querySelector('input[name="title"]').value;
  const dueDate = form.querySelector('input[name="dueDate"]').value;
  const button = form.querySelector('button[type="submit"]');
  if (button) button.disabled = true;

  let response;
  try {
    response = await fetch(`/api/practices/${practiceId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ title, dueDate }),
    });
  } catch {
    editingPracticeId = null;
    renderGrid(currentData, 'No s\'han pogut desar els canvis');
    return;
  }

  if (!response.ok) {
    const message = await errorMessageFrom(response, 'No s\'han pogut desar els canvis');
    editingPracticeId = null;
    renderGrid(currentData, message);
    return;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    editingPracticeId = null;
    renderGrid(currentData, 'No s\'han pogut desar els canvis');
    return;
  }

  editingPracticeId = null;
  renderGrid(data, undefined, 'Canvis desats');
}

// The sentence of the practice delete confirmation, naming the practice and
// warning that its deliveries go with it.
function describePracticeDelete(practice) {
  if (!practice) return 'Aquesta pràctica i totes les seves entregues s\'esborraran definitivament.';
  return `S'esborrarà ${practice.title} i totes les seves entregues. Aquesta acció no es pot desfer.`;
}

// Delete a practice (and, in the same cascade, its deliveries) once the teacher
// confirms it, then redraw the grid from the server response.
async function handleDeletePractice(button) {
  const practiceId = Number(button.dataset.practiceId);
  const practice = findCurrentPractice(practiceId);

  const confirmed = await askConfirmation('Esborrar la pràctica?', describePracticeDelete(practice));
  if (!confirmed) return;

  button.disabled = true;

  let response;
  try {
    response = await fetch(`/api/practices/${practiceId}`, { method: 'DELETE', cache: 'no-store' });
  } catch {
    renderGrid(currentData, 'No s\'han pogut desar els canvis');
    return;
  }

  if (!response.ok) {
    const message = await errorMessageFrom(response, 'No s\'han pogut desar els canvis');
    renderGrid(currentData, message);
    return;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    renderGrid(currentData, 'No s\'han pogut desar els canvis');
    return;
  }

  editingPracticeId = null;
  renderGrid(data, undefined, 'Pràctica esborrada');
}

// Add the practice typed in the "Nova pràctica" form with POST /api/practices,
// then redraw the grid from the server response (no reload) so the new column
// appears. A failure keeps the grid visible and shows the error under the form.
async function handleAddPractice(event) {
  event.preventDefault();

  // A new attempt starts from a clean feedback line.
  setPracticeFormMessage('');

  const button = practiceForm.querySelector('button[type="submit"]');
  if (button) button.disabled = true;

  try {
    const title = practiceTitleInput.value;
    const dueDate = practiceDueInput.value;

    let response;
    try {
      response = await fetch('/api/practices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ title, dueDate }),
      });
    } catch {
      setPracticeFormMessage('No s\'han pogut desar els canvis', { error: true });
      return;
    }

    if (!response.ok) {
      const message = await errorMessageFrom(response, 'No s\'han pogut desar els canvis');
      setPracticeFormMessage(message, { error: true });
      return;
    }

    let data;
    try {
      data = await response.json();
    } catch {
      setPracticeFormMessage('No s\'han pogut desar els canvis', { error: true });
      return;
    }

    // The practice is added: clear the form and redraw the grid from the response.
    practiceForm.reset();
    editingPracticeId = null;
    renderGrid(data);
    setPracticeFormMessage('Pràctica afegida');
    practiceTitleInput.focus();
  } finally {
    if (button) button.disabled = false;
  }
}

// One delegated listener: a form submit bubbles to the grid section, so a cell,
// a student row or a practice header redrawn by a previous save keeps working
// without rebinding anything.
gridSection.addEventListener('submit', (event) => {
  const form = event.target;
  if (form && form.classList.contains('student-edit')) {
    handleRename(event);
    return;
  }
  if (form && form.classList.contains('practice-edit')) {
    handleRenamePractice(event);
    return;
  }
  handleSave(event);
});

// One delegated listener for every action of the grid — the "Esborra" of a
// marked cell, the "Edita", "Cancel·la" and "Esborra" of a student, and the
// "Edita", "Cancel·la" and "Esborra" of a practice — which also survives every
// redraw of the grid.
gridSection.addEventListener('click', (event) => {
  if (!event.target.closest) return;

  const undo = event.target.closest('button.cell__undo');
  if (undo) {
    handleUndo(undo);
    return;
  }

  const edit = event.target.closest('button[data-action="edit-student"]');
  if (edit) {
    startEdit(Number(edit.dataset.studentId));
    return;
  }

  const cancel = event.target.closest('button[data-action="cancel-edit"]');
  if (cancel) {
    cancelEdit();
    return;
  }

  const remove = event.target.closest('button[data-action="delete-student"]');
  if (remove) {
    handleDelete(remove);
    return;
  }

  const editPractice = event.target.closest('button[data-action="edit-practice"]');
  if (editPractice) {
    startPracticeEdit(Number(editPractice.dataset.practiceId));
    return;
  }

  const cancelPractice = event.target.closest('button[data-action="cancel-practice-edit"]');
  if (cancelPractice) {
    cancelPracticeEdit();
    return;
  }

  const deletePracticeButton = event.target.closest('button[data-action="delete-practice"]');
  if (deletePracticeButton) handleDeletePractice(deletePracticeButton);
});

// The "Nou alumne" form at the bottom of the page.
studentForm.addEventListener('submit', handleAddStudent);

// The "Nova pràctica" form at the bottom of the page.
practiceForm.addEventListener('submit', handleAddPractice);

// Typing in "Filtra per nom" redraws the rows from the data already loaded, with
// no reload and no request. The field is outside the redrawn area, so it keeps
// the focus and the text while the rows update.
filterInput.addEventListener('input', () => {
  if (!currentData) return;
  renderGrid(currentData);
});

loadGrid();
