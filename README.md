# Lliuraments

Lliuraments és una aplicació web senzilla perquè un docent porti el seguiment de les entregues de deures d'una classe. La pantalla principal és una graella amb una fila per alumne i una columna per pràctica: cada casella indica si l'alumne ha lliurat la pràctica **a temps**, **tard** o si encara la té **pendent**.

No té login ni base de dades. És una pàgina HTML, CSS i JavaScript sense dependències, servida per un petit servidor de Node.js que desa totes les dades en un fitxer JSON.

## Què s'hi pot fer

- Consultar la graella d'alumnes i pràctiques amb l'estat de cada entrega: **Lliurat**, **Tard** o **Pendent**.
- Marcar una entrega triant-ne la data. Si la data és igual o anterior a la data límit, compta com a lliurada a temps; si és posterior, compta com a tard.
- Esborrar una entrega ja marcada, amb un diàleg de confirmació.
- Afegir alumnes (nom i grup) i pràctiques (títol i data límit).
- Editar i esborrar alumnes i pràctiques. En esborrar-ne un, també s'esborren les seves entregues.
- Veure, a cada fila, els totals de l'alumne: entregades, tard i pendents.
- Veure, a cada columna, el percentatge d'entreges de la pràctica i els dies que queden fins a la data límit (o **Terminada** si ja ha passat).
- Fer servir la pàgina en mòbil: per sota de 700 px la graella es converteix en una targeta per alumne.

Els canvis es desen al servidor i la graella es redibuixa sense recarregar la pàgina.

## Requisits

- **Node.js 18 o superior**. El projecte no té dependències externes: no cal executar `npm install`.
- Un navegador actual.

## Engegar l'aplicació

Des de l'arrel del repositori:

```bash
npm start
```

Això engega el servidor a `http://localhost:3000`. Obre aquesta adreça al navegador. Per aturar-lo, prem `Ctrl+C` al terminal.

Si vols canviar el port, defineix la variable d'entorn `PORT` abans d'engegar-lo.

## Executar les proves

```bash
npm test
```

Les proves utilitzen el mòdul `node:test` i no necessiten cap dependència. Les proves de l'API engeguen el servidor en un port efímer i treballen sobre una còpia temporal del fitxer de dades, de manera que **no modifiquen** `data/lliuraments.json`.

## Estructura de carpetes

```text
lliuraments/
├─ server.js              Servidor HTTP: fitxers estàtics i API JSON
├─ package.json           Scripts npm i configuració del projecte
├─ opencode.json          Configuració d'OpenCode
├─ AGENTS.md              Regles de treball dels agents
├─ PLAN.md                Objectiu, model de dades, API i llista de tasques
├─ data/
│  └─ lliuraments.json    Totes les dades de l'aplicació
├─ webs/
│  ├─ index.html          L'única pàgina
│  ├─ styles.css          Tot l'estil, inclòs el disseny per a mòbil
│  ├─ main.js             Codi del navegador: crides fetch, renderitzat i esdeveniments
│  └─ lliuraments.js      Lògica pura compartida amb el servidor i les proves
├─ tests/
│  ├─ lliuraments.test.mjs Unitats de la lògica pura
│  └─ api.test.mjs         Proves HTTP de l'API
├─ tasks/                  Una fitxa Markdown per tasca
└─ .agents/                Agents, ordres i skills del flux de treball
```

La carpeta `ia-01-one-shot/` conté exemples antics sense relació amb l'aplicació.

`server.js` exporta `createServer(dataFile)`, que retorna un servidor sense posar-se a escoltar; només escolta quan el fitxer s'executa directament (per exemple, amb `npm start`).

## On es desen les dades

Totes les dades són a `data/lliuraments.json`. El fitxer comença amb dades d'exemple i té tres llistes:

```json
{
  "practices": [
    { "id": 1, "title": "Xifres significatives", "dueDate": "2026-10-15" }
  ],
  "students": [
    { "id": 1, "name": "Anna Puig", "group": "1r BAT A" }
  ],
  "deliveries": [
    { "studentId": 1, "practiceId": 1, "date": "2026-10-17" }
  ]
}
```

- `practices`: `id`, `title` i `dueDate` (data límit).
- `students`: `id`, `name` i `group`.
- `deliveries`: `studentId`, `practiceId` i `date`. No tenen `id` propi: cada entrega s'identifica per la parella alumne/pràctica.

Detalls del format:

- Els `id` són enters i s'assignen automàticament (el més gran existent més u); no es reutilitzen després d'esborrar.
- Les dates són cadenes `AAAA-MM-DD` i es comparen com a dies de calendari en UTC.
- L'estat d'una entrega no s'emmagatzema: es dedueix de la data de lliurament i de la data límit.
- En esborrar un alumne o una pràctica, també s'esborren les seves entregues.
- Cada canvi reescriu el fitxer sencer de manera atòmica (primer un fitxer temporal i després un reanomenament).

## Rutes de l'API

El servidor serveix els fitxers de `webs/` i una API JSON sota `/api`.

| Mètode i ruta | Què fa |
|---|---|
| `GET /api/data` | Retorna tot l'objecte `{ practices, students, deliveries }`. |
| `POST /api/students` | Crea un alumne. Cos: `{ "name", "group" }` (el grup és opcional). |
| `PUT /api/students/:id` | Modifica el nom i el grup d'un alumne. Cos: `{ "name", "group" }` (si no s'hi envia el grup, es conserva l'actual). |
| `DELETE /api/students/:id` | Esborra un alumne i les seves entregues. |
| `POST /api/practices` | Crea una pràctica. Cos: `{ "title", "dueDate" }`. |
| `PUT /api/practices/:id` | Modifica el títol i la data límit d'una pràctica. Cos: `{ "title", "dueDate" }`. |
| `DELETE /api/practices/:id` | Esborra una pràctica i les seves entregues. |
| `POST /api/deliveries` | Marca una entrega. Cos: `{ "studentId", "practiceId", "date" }`. |
| `DELETE /api/deliveries/:studentId/:practiceId` | Esborra una entrega concreta. |

Cada escriptura correcta respon `200` amb l'objecte complet i actualitzat. Els errors responen amb un cos `{ "error": "..." }`:

- `400` per a una petició mal formada o amb dades no vàlides.
- `404` per a un `id` o una ruta desconeguts.
- `409` en intentar marcar una casella que ja té una entrega.
- `500` si no s'ha pogut llegir o desar el fitxer de dades.

## Avís important

Lliuraments és una eina per a **un sol usuari**, sense login ni control d'accés. Està pensada per executar-se a l'ordinador del docent i per accedir-hi des de `localhost`.

**No la publiquis a internet ni la facis servir amb dades reals d'alumnes en un entorn accessible per tercers.** El servidor no autentica ningú i les dades són en un fitxer JSON sense xifrar.

## Desenvolupament amb agents

El projecte es desenvolupa amb agents d'OpenCode. Les regles del flux de treball, els agents, les ordres i les skills són a `AGENTS.md` i a la carpeta `.agents/`. Les tasques i el seu estat es gestionen a `PLAN.md` i a `tasks/`.
