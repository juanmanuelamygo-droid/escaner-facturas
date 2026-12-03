// Proveedores conocidos: se aprenden de los nombres de las facturas ya archivadas
// ("dd-mm-aaaa PROVEEDOR.pdf") y de lo que cada persona guarda. Al leer una factura,
// si el texto contiene un proveedor conocido se usa tal cual, con la misma escritura de siempre.

const FORMAS = /\b(S\s?L\s?U|S\s?L\s?L|S\s?L\s?N\s?E|S\s?L|S\s?A\s?U|S\s?A|S\s?COOP(\s?AND)?|C\s?B|SOCIEDAD\s+(LIMITADA|ANONIMA|COOPERATIVA)(\s+UNIPERSONAL)?|SRL|S\s?R\s?L|BV|NV|SPRL|SRL|GMBH|LTD|SAS|SARL)\b/g;
const PALABRAS_VACIAS = new Set(["DE", "DEL", "LA", "LAS", "EL", "LOS", "Y", "E", "EN"]);

/** Mayúsculas, sin tildes ni puntuación ni forma jurídica: "Jiménez Maña, S.L.U." -> "JIMENEZ MANA" */
export function normalizar(s) {
  return s
    .toUpperCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function nucleo(s) {
  return normalizar(s).replace(FORMAS, " ").replace(/\s+/g, " ").trim();
}

/** "03-11-2026 RECACOR, S.A..pdf" -> "RECACOR, S.A." (o null si no sigue el formato) */
export function proveedorDeArchivo(nombre) {
  const m = nombre.match(/^\s*\d{1,2}[-_.]\d{1,2}[-_.]\d{2,4}\s+(.+?)\s*\.(pdf|jpe?g|png|heic)$/i);
  if (!m) return null;
  let p = m[1]
    .replace(/\s*\(\d+\)\s*$/, "")   // "(2)"
    .replace(/\s*_\d+\s*$/, "")      // "_2"
    .replace(/\s+/g, " ")
    .trim();
  return nucleo(p).length >= 3 ? p : null;
}

// Distancia de edición (para tolerar errores de lectura: 0/O, 1/I, letras perdidas...)
function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 99;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/**
 * Busca en el texto del OCR algún proveedor conocido.
 * Devuelve { nombre, puntos } del mejor o null.
 */
export function buscarProveedor(texto, conocidos, empresasPropias = []) {
  const propias = empresasPropias.map(nucleo).filter(Boolean);
  const lineas = texto.split(/\r?\n/).map(normalizar).filter(Boolean);
  const textoN = " " + lineas.join(" ") + " ";
  let mejor = null;

  // Un mismo núcleo puede tener varias escrituras: nos quedamos con la más usada
  const porNucleo = new Map();
  for (const [nombre, veces] of conocidos) {
    const n = nucleo(nombre);
    if (n.length < 4 || propias.some((p) => n.includes(p))) continue;
    const prev = porNucleo.get(n);
    if (!prev || veces > prev.veces) porNucleo.set(n, { nombre, veces });
  }

  for (const [n, { nombre, veces }] of porNucleo) {
    const palabras = n.split(" ").filter((w) => !PALABRAS_VACIAS.has(w));
    let puntos = 0;
    let pos = -1;

    if (textoN.includes(" " + n + " ")) {
      puntos = 100 + n.length; // aparece exacto
      pos = lineas.findIndex((l) => (" " + l + " ").includes(" " + n + " "));
    } else if (n.length >= 6) {
      // Aproximado: buscar en cada línea una ventana de palabras parecida (errores de OCR)
      const nPal = n.split(" ").length;
      lineas.forEach((l, i) => {
        const ws = l.split(" ");
        for (let k = 0; k + nPal <= ws.length; k++) {
          const trozo = ws.slice(k, k + nPal).join(" ");
          const dist = distancia(trozo, n);
          const tolerancia = n.length >= 14 ? 3 : n.length >= 9 ? 2 : 1;
          if (dist <= tolerancia) {
            const p = 80 + n.length - dist * 10;
            if (p > puntos) { puntos = p; pos = i; }
          }
        }
      });
    }
    if (!puntos) continue;
    // Una sola palabra corta y común se confunde fácil: exigir algo más
    if (palabras.length === 1 && n.length < 6) puntos -= 40;
    puntos += Math.min(veces, 20);        // proveedores habituales
    puntos -= Math.max(0, pos) * 1.5;     // el emisor suele ir arriba
    if (!mejor || puntos > mejor.puntos) mejor = { nombre, puntos };
  }
  return mejor && mejor.puntos >= 60 ? mejor : null;
}

// ---------- Memoria local ----------
const CLAVE = "proveedores-v1";

export function cargarConocidos() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE) || "{}");
    return { fecha: d.fecha || 0, nombres: new Map(d.nombres || []) };
  } catch {
    return { fecha: 0, nombres: new Map() };
  }
}

export function guardarConocidos(nombres, fecha = Date.now()) {
  const lista = [...nombres].sort((a, b) => b[1] - a[1]).slice(0, 3000);
  localStorage.setItem(CLAVE, JSON.stringify({ fecha, nombres: lista }));
}

export function añadirConocido(nombre) {
  const { fecha, nombres } = cargarConocidos();
  nombres.set(nombre, (nombres.get(nombre) || 0) + 1);
  guardarConocidos(nombres, fecha);
}
