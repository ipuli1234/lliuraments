// Page code for the Lliuraments grid. Fetches data from the API and renders the
// grid. An empty cell offers a date picker and a "Desa" button that saves the
// delivery through POST /api/deliveries and redraws the grid from the response
// (no reload); a marked cell is locked and only shows its status and date. All
// dynamic text is inserted with textContent (never innerHTML) so data can never
// inject markup.

import { cellStatus, renderCellText } from './lliuraments.js';

const gridSection = document.getElementById('grid');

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

// An empty cell: a labelled date picker and a "Desa" button, wrapped in a form
// so the whole cell submits as one action. The student and practice ids ride on
// the form so the submit handler knows which cell was saved.
function buildEmptyCell(student, practice) {
  const cell = document.createElement('td');
  cell.dataset.label = practice.title;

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
  cell.append(form);
  return cell;
}

// A marked cell: only the status text and the date, with no control to change
// them (undoing a delivery is out of scope here).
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
// grid stays visible and the message sits above it, so a failed save never
// blanks the page.
function renderGrid(data, error) {
  currentData = data;
  const grid = buildGrid(data);
  gridSection.setAttribute('aria-busy', 'false');
  if (grid && error) {
    gridSection.replaceChildren(statusMessage(error, { error: true }), grid);
  } else if (grid) {
    gridSection.replaceChildren(grid);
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

// One delegated listener: a form submit bubbles to the grid section, so a cell
// redrawn by a previous save keeps working without rebinding anything.
gridSection.addEventListener('submit', (event) => {
  handleSave(event);
});

loadGrid();
