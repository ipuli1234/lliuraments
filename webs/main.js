// Page code for the Lliuraments grid. Fetches data from the API and renders
// the read-only grid. All dynamic text is inserted with textContent (never
// innerHTML) so data can never inject markup.

import { cellStatus, renderCellText } from './lliuraments.js';

const gridSection = document.getElementById('grid');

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
      // Pass the whole data object: cellStatus needs the practice dueDate to
      // tell a late delivery from an on-time one.
      const status = cellStatus(data, student.id, practice.id);
      const cell = document.createElement('td');
      cell.dataset.label = practice.title;
      cell.append(el('span', STATUS_CLASS[status] || 'badge', renderCellText(status)));
      row.append(cell);
    }
    tbody.append(row);
  }
  table.append(tbody);

  scroll.append(table);
  return scroll;
}

function showMessage(text) {
  const message = el('p', 'grid__status');
  message.setAttribute('role', 'status');
  message.textContent = text;
  gridSection.replaceChildren(message);
}

// Replace the grid with a plain message (loading, empty or error state).
function showStatus(text) {
  gridSection.setAttribute('aria-busy', 'false');
  showMessage(text);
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
  const grid = buildGrid(data);
  if (grid) {
    gridSection.setAttribute('aria-busy', 'false');
    gridSection.replaceChildren(grid);
  } else {
    showStatus('No hi ha dades per mostrar');
  }
}

loadGrid();
