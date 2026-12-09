// Page code for the Lliuraments grid. Fetches data from the API and renders the
// grid. An empty cell offers a date picker and a "Desa" button that saves the
// delivery through POST /api/deliveries and redraws the grid from the response
// (no reload); a marked cell shows its status, its date and an "Esborra" button
// that asks for confirmation and then deletes the delivery with DELETE
// /api/deliveries/:studentId/:practiceId. All dynamic text is inserted with
// textContent (never innerHTML) so data can never inject markup.

import { cellStatus, renderCellText } from './lliuraments.js';

const gridSection = document.getElementById('grid');

// The confirmation dialog, its message line and its two buttons (see
// index.html). It is opened with showModal() so the browser traps the focus
// inside it and Esc cancels it, without any native confirm() dialog.
const confirmDialog = document.getElementById('confirm-dialog');
const confirmMessage = document.getElementById('confirm-dialog-message');
const confirmButton = confirmDialog.querySelector('[data-choice="confirm"]');
const cancelButton = confirmDialog.querySelector('[data-choice="cancel"]');

// The data currently shown, so a failed save can redraw the same grid (with an
// error message) instead of blanking the page.
let currentData = null;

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

// Build the whole grid table from the data object returned by the API.
function buildGrid(data) {
  const { practices = [], students = [] } = data || {};

  // Without students or practices there is nothing to draw: say so instead of
  // leaving an empty area where the grid should be.
  if (practices.length === 0 || students.length === 0) return null;

  const scroll = el('div', 'grid-scroll');
  const table = el('table', 'grid');

  const headRow = document.createElement('tr');
  const corner = document.createElement('th');
  corner.scope = 'col';
  corner.className = 'corner';
  corner.textContent = 'Alumne';
  headRow.append(corner);
  for (const practice of practices) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.className = 'practice-col';
    th.append(el('span', 'practice-col__title', practice.title));
    const due = formatDate(practice.dueDate);
    if (due) th.append(el('span', 'practice-col__due', `Lliurament: ${due}`));
    headRow.append(th);
  }
  const thead = document.createElement('thead');
  thead.append(headRow);
  table.append(thead);

  const tbody = document.createElement('tbody');
  for (const student of students) {
    const row = document.createElement('tr');

    const nameCell = document.createElement('th');
    nameCell.scope = 'row';
    nameCell.className = 'student-col';
    nameCell.append(el('span', 'student-col__name', student.name));
    if (student.group) nameCell.append(el('span', 'student-col__group', student.group));
    row.append(nameCell);

    for (const practice of practices) {
      const delivery = (data.deliveries || []).find(
        (entry) => entry.studentId === student.id && entry.practiceId === practice.id,
      );
      // A cell with a delivery is locked (status + date only); an empty one
      // offers the date picker and the Desa button.
      row.append(delivery ? buildMarkedCell(data, student, practice) : buildEmptyCell(student, practice));
    }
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
  gridSection.replaceChildren(statusMessage(text, options));
}

// A message-only state that also marks the section as no longer busy.
function showStatus(text) {
  gridSection.setAttribute('aria-busy', 'false');
  showMessage(text);
}

// Redraw the grid from a data object. When `error` is a non-empty string the
// grid stays visible and the message sits above it, so a failed request never
// blanks the page; `notice` is a neutral confirmation shown in the same place.
function renderGrid(data, error, notice) {
  currentData = data;
  const grid = buildGrid(data);
  gridSection.setAttribute('aria-busy', 'false');
  const feedback = error
    ? statusMessage(error, { error: true })
    : notice
      ? statusMessage(notice)
      : null;
  if (grid) {
    gridSection.replaceChildren(...(feedback ? [feedback, grid] : [grid]));
  } else {
    showStatus('No hi ha dades per mostrar');
  }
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
// change nothing. The dialog is filled in with a plain text message (the
// student and the practice, when known).
function askConfirmation(message) {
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

  const confirmed = await askConfirmation(describeUndo(studentId, practiceId));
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

// One delegated listener: a form submit bubbles to the grid section, so a cell
// redrawn by a previous save keeps working without rebinding anything.
gridSection.addEventListener('submit', (event) => {
  handleSave(event);
});

// One delegated listener for the "Esborra" buttons of the marked cells, which
// also survives every redraw of the grid.
gridSection.addEventListener('click', (event) => {
  const button = event.target.closest && event.target.closest('button.cell__undo');
  if (!button) return;
  handleUndo(button);
});

loadGrid();
