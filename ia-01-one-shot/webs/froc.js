/* ==========================================================================
   FROC! – un clon de Frogger amb sprites de píxels dibuixats en codi
   --------------------------------------------------------------------------
   El tauler fa 16 files de 15 columnes (de dalt a baix):
     fila 0     : zona d'ARRIBADA amb 5 forats on la granota s'hi amaga
     files 1-6  : el RIU (aigua) → cocodrils (enemics) i troncs (hi floten)
     fila 7     : vorera de seguretat
     files 8-13 : la CARRETERA → cotxes i camions (enemics)
     fila 14    : vorera de seguretat
     fila 15    : zona d'INICI de la granota

   Tota la gràfica són sprites: cada sprite es defineix amb un "mapa de
   píxels" (cada lletra és un color) i es pinta al canvas.
   ========================================================================== */
(() => {
  'use strict';

  // ------------------------------------------------------------------
  // Configuració del tauler
  // ------------------------------------------------------------------
  const COLS = 15;            // amplada del mapa, en caselles
  const FILES = 16;           // alçada del mapa, en caselles
  const CAS = 32;             // mida d'una casella, en píxels
  const AMB = COLS * CAS;     // amplada del canvas
  const ALB = FILES * CAS;    // alçada del canvas

  const TEMPS_INICIAL = 60;   // segons per travessar
  const PUNTS_FILEA = 10;     // punts per casella de progrés
  const PUNTS_FORAT = 200;    // punts per granota que arriba a un forat
  const VIDES_INICIALS = 3;

  // Files del mapa (0 = dalt). El riu és a la part de dalt!
  const FILA_ARRIBADA = 0;
  const FILES_RIU = [1, 2, 3, 4, 5, 6];
  const FILES_CARRETERA = [8, 9, 10, 11, 12, 13];
  const FILA_INICI = 15;      // la granota neix a la vorera de baix

  // ------------------------------------------------------------------
  // Paleta de colors i definició dels sprites (mapes de píxels)
  // ------------------------------------------------------------------
  const PALETA = {
    G: '#3fae4a', // verd granota
    L: '#7fdc56', // verd clar
    W: '#ffffff', // blanc
    B: '#101018', // negre
    R: '#e04940', // vermell
    P: '#8f2d24', // vermell fosc
    Y: '#f2c94c', // groc
    O: '#c97b3a', // taronja (troncs)
    N: '#8a5a2b', // marró (troncs)
    C: '#3fb2e8', // cian (aigua)
    U: '#1b6fa8', // blau fosc (aigua)
    H: '#66d17a', // verd clar (cocodrils)
    F: '#2e7d3a', // verd mitjà (cocodrils)
    X: '#241a10', // marró molt fosc (contorns)
    Z: '#7a84a8', // gris metàl·lic
    E: '#5c657f', // asfalt clar
    S: '#2a2438', // asfalt fosc
    K: '#14100c', // negre pur
  };

  // La granota, vista des de dalt (cap cap amunt). Les versions per
  // moure-la cap a baix/esquerra/dreta es generen girant aquest mapa.
  const MAPA_FROG = [
    '..G.....G..',
    '.GLG...GLG.',
    '.GWG.G.GWG.',
    '.GGGGGGGGG.',
    'GGGGGGGGGGG',
    'GLGGGGGGGLG',
    'GGGGGGGGGGG',
    '.GGGGGGGGG.',
    '.GG.G.G.GG.',
    '.GG.G.G.GG.',
    '..G.....G..',
  ];

  const MAPA_COTXE = [
    '..RRRRRRRR..',
    '.RRRRRRRRRR.',
    '.RWWRRRRWWR.',
    '.RWWRRRRWWR.',
    'RRRRRRRRRRRR',
    'RBBBBBBBBBBR',
  ];

  const MAPA_COTXE_ESPORT = [
    '..MMMMMMM..',
    '.MMMMMMMMM.',
    '.MWWMMMWM..',
    '.MMMMMMMMM.',
    'BMMMMMMMMMB',
  ];

  const MAPA_CAMIO = [
    'YYYYYYYYYYYY',
    'YZZZZZZZZZZY',
    'YZZZZZZZZZZY',
    'YYYYYYYYYYYY',
    'BBBBBBBBBBBB',
  ];

  const MAPA_COCODRIL = [
    '.HHHHHHHHH..',
    'HHHHHHHHHHH.',
    'HFFHHHHHHFFH',
    'HHHHHHHHHHH.',
    '.HHHHHHHHH..',
  ];

  const MAPA_TRONC = [
    '.OOOOOOOOOO.',
    'ONNNNNNNNNNO',
    'OOOOOOOOOOOO',
  ];

  const MAPA_ONA = [
    '..CC....CC..',
    '.CC.CC.CC.C.',
    '..CC....CC..',
  ];

  const MAPA_FORAT = [
    'UUUUUUUUUUUU',
    'UKKKKKKKKKKU',
    'UK........KU',
    'UK........KU',
    'UK........KU',
    'UK........KU',
    'UK........KU',
    'UUUUUUUUUUUU',
  ];

  // ------------------------------------------------------------------
  // Utilitats gràfiques: construcció i dibuix d'sprites
  // ------------------------------------------------------------------
  const SPRITES = {}; // caché d'sprites ja construïts

  /** Converteix un mapa de píxels en un canvas petit (1 px lògic = escala px). */
  function construeixSprite(mapa, escala = 2) {
    const c = document.createElement('canvas');
    c.width = mapa[0].length * escala;
    c.height = mapa.length * escala;
    const x = c.getContext('2d');
    for (let y = 0; y < mapa.length; y++) {
      for (let i = 0; i < mapa[y].length; i++) {
        const ch = mapa[y][i];
        if (ch === '.') continue;
        x.fillStyle = PALETA[ch] || '#f0f';
        x.fillRect(i * escala, y * escala, escala, escala);
      }
    }
    return c;
  }

  /** Gira un mapa de píxels verticalment (amunt <-> avall). */
  function mapaCapgirat(mapa) {
    return mapa.slice().reverse();
  }

  /** Dibuixa un sprite del caché; amb vol=true es dibuixa mirall. */
  function dibuixa(ctx, nom, x, y, vol = false) {
    const s = SPRITES[nom];
    if (!s) return;
    if (vol) {
      ctx.save();
      ctx.translate(x + s.width, y);
      ctx.scale(-1, 1);
      ctx.drawImage(s, 0, 0);
      ctx.restore();
    } else {
      ctx.drawImage(s, x, y);
    }
  }

  // ------------------------------------------------------------------
  // So: petits beep-s amb la Web Audio API (sense fitxers externs)
  // ------------------------------------------------------------------
  let audio = null;

  function bip(freq = 440, durada = 0.08, tipus = 'square', volum = 0.04) {
    if (!audio) return;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = tipus;
    o.frequency.value = freq;
    g.gain.value = volum;
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + durada);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + durada);
  }

  function soMort() {
    bip(220, 0.18, 'sawtooth', 0.06);
    setTimeout(() => bip(140, 0.28, 'sawtooth', 0.06), 120);
  }

  function soForat() {
    bip(660, 0.09, 'square', 0.05);
    setTimeout(() => bip(880, 0.09, 'square', 0.05), 90);
    setTimeout(() => bip(1320, 0.16, 'square', 0.05), 180);
  }

  // ------------------------------------------------------------------
  // Dibuix del fons (carreteres, voreres, gespa i riu)
  // ------------------------------------------------------------------
  function pintaFons(ctx) {
    // gespa (files d'arribada, vorera central i zona d'inici)
    ctx.fillStyle = '#14361b';
    ctx.fillRect(0, 0, AMB, CAS);                       // fila 0
    ctx.fillRect(0, 7 * CAS, AMB, CAS);                 // vorera central
    ctx.fillRect(0, 14 * CAS, AMB, CAS);                // vorera inferior
    ctx.fillRect(0, 15 * CAS, AMB, CAS);                // zona d'inici

    // riu
    ctx.fillStyle = '#173f66';
    ctx.fillRect(0, CAS, AMB, 6 * CAS);

    // carretera
    ctx.fillStyle = '#23232e';
    ctx.fillRect(0, 8 * CAS, AMB, 6 * CAS);

    // ratlles discontinues de la carretera (una per fila)
    ctx.fillStyle = '#4a4a5e';
    for (let f = 0; f < 6; f++) {
      const y = (8 + f) * CAS + CAS / 2 - 1;
      for (let x = 8; x < AMB; x += 48) ctx.fillRect(x, y, 24, 2);
    }

    // onades de l'aigua, repetint l'sprite
    for (let f = 1; f <= 6; f++) {
      for (let c = 0; c < COLS; c++) {
        if ((c * 7 + f * 13) % 3 === 0) {
          dibuixa(ctx, 'ona', c * CAS + 4, f * CAS + 10);
        }
      }
    }
  }
// === PART 2 ===


  // ------------------------------------------------------------------
  // Estat del joc
  // ------------------------------------------------------------------
  const canvas = document.getElementById('joc');
  const ctx = canvas.getContext('2d');
  const elPunts = document.getElementById('punts');
  const elVides = document.getElementById('vides');
  const elTemps = document.getElementById('temps');
  const elForats = document.getElementById('forats');
  const elCapa = document.getElementById('capa-missatge');
  const elTitol = document.getElementById('missatge-titol');
  const elText = document.getElementById('missatge-text');
  const elBotto = document.getElementById('btn-inici');

  const FORATS_COL = [1, 4, 6, 8, 10]; // columnes dels 5 forats

  let estat = 'inici';        // 'inici' | 'jugant' | 'pausat' | 'mort' | 'final'
  let vides = VIDES_INICIALS;
  let punts = 0;
  let temps = TEMPS_INICIAL;
  let forats = [];            // [{col, omplert}]
  let entitats = [];          // cotxes, camions, cocodrils i troncs
  let frog = null;
  let rellotge = 0;           // acumulador de temps per al compte enrere

  // ------------------------------------------------------------------
  // Muntatge d'sprites i del nivell
  // ------------------------------------------------------------------
  function construeixSprites() {
    SPRITES.frog = construeixSprite(MAPA_FROG);
    SPRITES.frogAvall = construeixSprite(mapaCapgirat(MAPA_FROG));
    SPRITES.frogDreta = construeixSprite(mapaGirat90(MAPA_FROG));
    SPRITES.frogEsq = construeixSprite(mapaGirat90(mapaCapgirat(MAPA_FROG)));
    SPRITES.cotxe = construeixSprite(MAPA_COTXE);
    SPRITES.esport = construeixSprite(MAPA_COTXE_ESPORT);
    SPRITES.camio = construeixSprite(MAPA_CAMIO);
    SPRITES.cocodril = construeixSprite(MAPA_COCODRIL);
    SPRITES.tronc = construeixSprite(MAPA_TRONC);
    SPRITES.ona = construeixSprite(MAPA_ONA);
    SPRITES.forat = construeixSprite(MAPA_FORAT);
  }

  /** Construeix un mapa de píxels girat 90° en sentit horari. */
  function mapaGirat90(mapa) {
    const amplada = mapa[0].length;
    const al2 = mapa.length;
    const sortida = [];
    for (let x = 0; x < amplada; x++) {
      let fila = '';
      for (let y = al2 - 1; y >= 0; y--) fila += mapa[y][x];
      sortida.push(fila);
    }
    return sortida;
  }

  /**
   * Definició del riu i la carretera.
   * Cada fila: [tipus, direcció (-1 esquerra, 1 dreta), velocitat px/s,
   *             quants elements hi ha, amplada en caselles]
   */
  const FILES_RIU_DEF = [
    { fila: 1, tipus: 'cocodril', dir: -1, vel: 52, n: 3 },
    { fila: 2, tipus: 'tronc', dir: +1, vel: 44, n: 4 },
    { fila: 3, tipus: 'cocodril', dir: +1, vel: 64, n: 3 },
    { fila: 4, tipus: 'tronc', dir: -1, vel: 58, n: 4 },
    { fila: 5, tipus: 'cocodril', dir: -1, vel: 46, n: 3, offset: 0.5 },
    { fila: 5, tipus: 'tronc', dir: +1, vel: 66, n: 3, offset: 0.0 },
    { fila: 6, tipus: 'cocodril', dir: +1, vel: 72, n: 4 },
  ];

  const FILES_CARR_DEF = [
    { fila: 8, tipus: 'cotxe', dir: -1, vel: 110, n: 4 },
    { fila: 9, tipus: 'cotxe', dir: +1, vel: 90, n: 5 },
    { fila: 10, tipus: 'cotxe', dir: -1, vel: 130, n: 3 },
    { fila: 10, tipus: 'camio', dir: -1, vel: 130, n: 1, offset: 0.5 },
    { fila: 11, tipus: 'cotxe', dir: +1, vel: 100, n: 4 },
    { fila: 12, tipus: 'cotxe', dir: -1, vel: 150, n: 5 },
    { fila: 13, tipus: 'cotxe', dir: +1, vel: 80, n: 4 },
    { fila: 13, tipus: 'camio', dir: +1, vel: 80, n: 1, offset: 0.5 },
  ];

  function construeixNivell() {
    entitats = [];
    const files = [...FILES_RIU_DEF, ...FILES_CARR_DEF];
    for (const f of files) {
      const amplada = f.tipus === 'camio' ? 2 : 1;
      const pas = (COLS * CAS) / f.n;
      for (let i = 0; i < f.n; i++) {
        entitats.push({
          tipus: f.tipus,
          fila: f.fila,
          dir: f.dir,
          vel: f.vel,
          amplada,
          x: (i + (f.offset || 0)) * pas - amplada * CAS,
        });
      }
    }
    forats = FORATS_COL.map((col) => ({ col, omplert: false }));
  }

  // ------------------------------------------------------------------
  // La granota
  // ------------------------------------------------------------------
  function neixGranota() {
    frog = {
      col: 7,
      fila: FILA_INICI,
      x: 7 * CAS + (CAS - 22) / 2,
      y: FILA_INICI * CAS + (CAS - 22) / 2,
      dir: 'amunt',
      carrer: null,      // tronc o cotxe que la transporta
      carrerDir: 0,
      filaMax: FILA_INICI, // fila més alta assolida (per puntuar)
    };
    temps = TEMPS_INICIAL;
    rellotge = 0;
  }

  // ------------------------------------------------------------------
  // Moviment de les entitats
  // ------------------------------------------------------------------
  function mouEntitats(dt) {
    for (const e of entitats) {
      const ampladaPx = e.amplada * CAS;
      e.x += e.dir * e.vel * dt;
      // fan un bucle: quan surten del pantalla tornen per l'altre costat
      if (e.dir < 0 && e.x < -ampladaPx) e.x = AMB + Math.random() * CAS;
      if (e.dir > 0 && e.x > AMB) e.x = -ampladaPx - Math.random() * CAS;
    }
  }

  /** Entitat que ocupa la casella (col, fila) donada, si n'hi ha. */
  function entitatA(col, fila) {
    for (const e of entitats) {
      if (e.fila !== fila) continue;
      const ampladaPx = e.amplada * CAS;
      if (col * CAS + CAS / 2 >= e.x && col * CAS + CAS / 2 <= e.x + ampladaPx) return e;
    }
    return null;
  }

  // ------------------------------------------------------------------
  // Accions del joc
  // ------------------------------------------------------------------
  function mor(cause) {
    if (estat !== 'jugant') return;
    vides--;
    soMort();
    if (vides <= 0) {
      estat = 'final';
      mostraCapa('FI DE PARTIDA', `La granota ho ha petat (${cause}). Prem ENTER per tornar-hi.`);
    } else {
      estat = 'pausat';
      setTimeout(() => {
        if (estat === 'pausat') {
          neixGranota();
          estat = 'jugant';
          amagaCapa();
          actualitzaHUD();
        }
      }, 900);
      mostraCapa('AUF!', `La granota ha mort (${cause}).`);
    }
    actualitzaHUD();
  }

  function arribaForat() {
    const f = forats.find((x) => Math.abs(x.col * CAS + CAS / 2 - (frog.x + 11)) < CAS * 0.6);
    punts += PUNTS_FILEA + PUNTS_FORAT;
    soForat();
    if (f) f.omplert = true;
    estat = 'pausat';
    setTimeout(() => {
      if (estat !== 'pausat') return;
      if (forats.every((x) => x.omplert)) {
        estat = 'final';
        mostraCapa('HAS GUANYAT!', `Totes les granotes s'han salvat! Punts: ${punts}`);
      } else {
        neixGranota();
        estat = 'jugant';
        amagaCapa();
      }
      actualitzaHUD();
    }, 900);
    actualitzaHUD();
  }

  // ------------------------------------------------------------------
  // Moviment de la granota (casella a casella)
  // ------------------------------------------------------------------
  function mouGranota(direccio) {
    if (estat !== 'jugant') return;
    frog.dir = direccio;
    let col = frog.col;
    let fila = frog.fila;
    if (direccio === 'esquerra') col--;
    else if (direccio === 'dreta') col++;
    else if (direccio === 'amunt') fila--;
    else fila++;

    if (col < 0 || col >= COLS) return; // no pot sortir del pantalla

    frog.col = col;
    frog.fila = fila;
    frog.x = col * CAS + (CAS - 22) / 2;
    frog.y = fila * CAS + (CAS - 22) / 2;

    if (fila < frog.filaMax) {
      punts += (frog.filaMax - fila) * PUNTS_FILEA;
      frog.filaMax = fila;
    }

    // zona d'arribada: busquem un forat
    if (fila === FILA_ARRIBADA) {
      const forat = forats.find(
        (x) => Math.abs(x.col * CAS + CAS / 2 - (frog.x + 11)) < CAS * 0.55
      );
      if (forat && !forat.omplert) {
        frog.x = forat.col * CAS + (CAS - 22) / 2;
        arribaForat();
      } else if (!forat) {
        mor('aigua freda'); // fora dels forats hi ha aigua
      }
      return;
    }

    // dins del riu: només és segur si estem sobre un tronc
    if (FILES_RIU.includes(fila)) {
      const e = entitatA(col, fila);
      if (e && e.tipus === 'tronc') {
        frog.carrer = e;
        frog.carrerDir = e.dir;
      } else {
        frog.carrer = null;
        mor('s\'ha ofegat');
      }
      return;
    }

    // carretera: qualsevol vehicle ens mata
    if (FILES_CARRETERA.includes(fila)) {
      const e = entitatA(col, fila);
      if (e) {
        if (e.tipus === 'tronc') {
          frog.carrer = e;
          frog.carrerDir = e.dir;
          return;
        }
        frog.carrer = null;
        mor('un cotxe l\'ha atropellat');
      }
    }
    frog.carrer = null;
  }

  // ------------------------------------------------------------------
  // Actualització per frame
  // ------------------------------------------------------------------
  function actualitza(dt) {
    if (estat !== 'jugant') return;

    mouEntitats(dt);

    // si la granota va damunt d'un tronc, el tronc se l'enduu
    if (frog.carrer) {
      frog.x += frog.carrerDir * frog.carrer.vel * dt;
      if (frog.x < -22 || frog.x > AMB - 22) {
        frog.carrer = null;
        mor('se l\'ha endut el corrent');
        return;
      }
      // si el tronc marxa, la granota cau a l'aigua
      const e = entitatA(Math.round((frog.x + 11 - CAS / 2) / CAS), frog.fila);
      if (!e || e.tipus !== 'tronc') {
        frog.carrer = null;
        mor('s\'ha ofegat');
        return;
      }
    }

    // xoc contra vehicles de la carretera (col·lisions per àrea)
    if (FILES_CARRETERA.includes(frog.fila) && !frog.carrer) {
      const e = entitatA(frog.col, frog.fila);
      if (e && e.tipus !== 'tronc') {
        frog.carrer = null;
        mor('un cotxe l\'ha atropellat');
        return;
      }
    }

    // cocodrils: si n'hi ha un que ens cobreix la casella, ens mengem
    const coc = entitats.find(
      (e) =>
        e.tipus === 'cocodril' &&
        e.fila === frog.fila &&
        frog.x + 22 > e.x + 4 &&
        frog.x < e.x + e.amplada * CAS - 4
    );
    if (coc) {
      frog.carrer = null;
      mor('un cocodril se l\'ha menjat');
      return;
    }

    // compte enrere
    rellotge += dt;
    if (rellotge >= 1) {
      rellotge -= 1;
      temps--;
      if (temps <= 0) {
        temps = 0;
        mor('s\'ha acabat el temps');
      }
      actualitzaHUD();
    }
  }

  // ------------------------------------------------------------------
  // Dibuix
  // ------------------------------------------------------------------
  function dibuixaTot() {
    ctx.clearRect(0, 0, AMB, ALB);
    pintaFons(ctx);

    // forats d'arribada
    for (const f of forats) {
      dibuixa(ctx, 'forat', f.col * CAS + 4, FILA_ARRIBADA * CAS + 8);
      if (f.omplert) dibuixa(ctx, 'frog', f.col * CAS + (CAS - 22) / 2, FILA_ARRIBADA * CAS + 5);
    }

    // entitats (cotxes, camions, cocodrils i troncs)
    for (const e of entitats) {
      if (e.tipus === 'tronc') dibuixa(ctx, 'tronc', e.x, e.fila * CAS + 10);
      else if (e.tipus === 'cocodril') dibuixa(ctx, 'cocodril', e.x, e.fila * CAS + 11, e.dir < 0);
      else if (e.tipus === 'camio') dibuixa(ctx, 'camio', e.x, e.fila * CAS + 10, e.dir < 0);
      else if (e.tipus === 'esport') dibuixa(ctx, 'esport', e.x, e.fila * CAS + 11, e.dir < 0);
      else dibuixa(ctx, 'cotxe', e.x, e.fila * CAS + 10, e.dir < 0);
    }

    // la granota
    if (frog && estat !== 'final') {
      const nom =
        frog.dir === 'avall' ? 'frogAvall' :
        frog.dir === 'esquerra' ? 'frogEsq' :
        frog.dir === 'dreta' ? 'frogDreta' : 'frog';
      dibuixa(ctx, nom, frog.x, frog.y);
    }
  }

  // ------------------------------------------------------------------
  // HUD (barra de dalt)
  // ------------------------------------------------------------------
  function actualitzaHUD() {
    elPunts.textContent = String(punts);
    elVides.textContent = '● '.repeat(Math.max(0, vides)).trim() || '–';
    elTemps.textContent = String(temps);
    elForats.textContent = forats.map((f) => (f.omplert ? '●' : '○')).join('');
  }

  function mostraCapa(titol, text) {
    elTitol.textContent = titol;
    elText.textContent = text;
    elCapa.classList.remove('amagada');
  }

  function amagaCapa() {
    elCapa.classList.add('amagada');
  }

  // ------------------------------------------------------------------
  // Arrencada i reinici
  // ------------------------------------------------------------------
  function comenca() {
    vides = VIDES_INICIALS;
    punts = 0;
    construeixNivell();
    neixGranota();
    estat = 'jugant';
    amagaCapa();
    actualitzaHUD();
  }

  // ------------------------------------------------------------------
  // Controls
  // ------------------------------------------------------------------
  const TECLAS = {
    ArrowUp: 'amunt', ArrowDown: 'avall', ArrowLeft: 'esquerra', ArrowRight: 'dreta',
    w: 'amunt', s: 'avall', a: 'esquerra', d: 'dreta',
    W: 'amunt', S: 'avall', A: 'esquerra', D: 'dreta',
  };

  window.addEventListener('keydown', (ev) => {
    if (audio && audio.state === 'suspended') audio.resume();
    if (ev.key === 'Enter' || ev.key === ' ') {
      if (estat === 'inici' || estat === 'final') {
        ev.preventDefault();
        comenca();
      }
      return;
    }
    const dir = TECLAS[ev.key];
    if (dir) {
      ev.preventDefault();
      mouGranota(dir);
    }
  });

  elBotto.addEventListener('click', () => {
    if (estat === 'inici' || estat === 'final') comenca();
  });

  // ------------------------------------------------------------------
  // Bucle principal
  // ------------------------------------------------------------------
  let darrer = performance.now();

  function bucle(avui) {
    const dt = Math.min((avui - darrer) / 1000, 0.05);
    darrer = avui;
    actualitza(dt);
    dibuixaTot();
    requestAnimationFrame(bucle);
  }

  // arrencada
  construeixSprites();
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
  } catch (e) {
    audio = null;
  }
  construeixNivell();
  neixGranota();
  actualitzaHUD();
  requestAnimationFrame(bucle);
})();

