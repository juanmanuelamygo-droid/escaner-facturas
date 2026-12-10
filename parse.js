// Lectura de la razón social y la fecha a partir del texto del OCR.
// Son heurísticas: el usuario siempre puede corregir el resultado antes de guardar.

const MESES = {
  enero: 1, ene: 1, febrero: 2, feb: 2, marzo: 3, mar: 3, abril: 4, abr: 4,
  mayo: 5, may: 5, junio: 6, jun: 6, julio: 7, jul: 7, agosto: 8, ago: 8,
  septiembre: 9, setiembre: 9, sep: 9, sept: 9, set: 9, octubre: 10, oct: 10,
  noviembre: 11, nov: 11, diciembre: 12, dic: 12,
  // francés y holandés (facturas de Bruselas) e inglés
  janvier: 1, janv: 1, fevrier: 2, février: 2, fevr: 2, févr: 2, mars: 3, avril: 4, avr: 4, mai: 5, juin: 6,
  juillet: 7, juil: 7, aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12, dec: 12, déc: 12,
  januari: 1, jan: 1, februari: 2, maart: 3, mrt: 3, april: 4, apr: 4, mei: 5, juni: 6, juli: 7,
  augustus: 8, aug: 8, september: 9, oktober: 10, okt: 10, november: 11, december: 12,
  january: 1, february: 2, march: 3, june: 6, july: 7, august: 8, october: 10,
};

function fechaValida(d, m, y) {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const f = new Date(y, m - 1, d);
  if (f.getDate() !== d) return null; // 31-02, etc.
  const dias = (Date.now() - f.getTime()) / 864e5;
  if (dias < -3) return null;            // una factura no puede ser del futuro
  if (dias > 3 * 365) return null;       // ni de hace más de 3 años
  return { d, m, y, antigua: dias > 400 };
}

// Corrige confusiones típicas del OCR dentro de algo con forma de fecha: O->0, l/I/|->1
function arreglarDigitos(linea) {
  return linea.replace(/[0-9OoIl|]{1,2}\s?[\/\-\.]\s?[0-9OoIl|]{1,2}\s?[\/\-\.]\s?[0-9OoIl|]{2,4}/g, (t) =>
    /\d/.test(t) ? t.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1") : t);
}

/** Devuelve la fecha más probable como "AAAA-MM-DD" (para <input type=date>) o "". */
export function extraerFecha(texto) {
  const lineas = texto.split(/\r?\n/);
  const candidatas = [];
  const nombresMes = Object.keys(MESES).sort((a, b) => b.length - a.length).join("|");
  const reNum = /(?<!\d)(\d{1,2})\s?[\/\-\.]\s?(\d{1,2})\s?[\/\-\.]\s?(\d{4}|\d{2})(?!\d)/g;
  const reIso = /(?<!\d)(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})(?!\d)/g;
  const reTxt = new RegExp(`(?<!\\d)(\\d{1,2})\\s*(?:de\\s+|[\\-\\/\\.\\s])\\s*(${nombresMes})\\.?\\s*(?:de\\s+|[\\-\\/\\.\\s])\\s*(\\d{4}|\\d{2})(?!\\d)`, "gi");

  lineas.forEach((original, i) => {
    const linea = arreglarDigitos(original);
    const l = linea.toLowerCase();
    // la etiqueta puede estar en la misma línea o justo encima (tablas)
    const cerca = ((lineas[i - 1] || "") + " " + l).toLowerCase();
    let puntos = -i * 0.1; // ligera preferencia por lo que aparece antes
    if (/fecha\s*(de\s*)?(la\s*)?(factura|emisi|expedici)|f\.\s*(factura|emisi)|date\s*(de\s*)?(la\s*)?facture|factuurdatum|invoice\s*date/.test(l)) puntos += 14;
    else if (/fecha|fec\.|date|datum|emisi[oó]n|expedici[oó]n/.test(l)) puntos += 9;
    else if (/fecha|date|datum/.test(cerca)) puntos += 5;
    if (/venc|caduc|entrega|pedido|albar[aá]n|desde|hasta|per[ií]odo|[ée]ch[ée]ance|vervaldatum|due\s*date|levering|livraison|validez|v[aá]lido/.test(l)) puntos -= 10;
    if (/nacimiento|alta|contrato|caducidad/.test(l)) puntos -= 10;
    const añadir = (f) => f && candidatas.push({ ...f, puntos: puntos - (f.antigua ? 4 : 0) });
    for (const m of linea.matchAll(reNum)) añadir(fechaValida(+m[1], +m[2], +m[3]));
    for (const m of linea.matchAll(reIso)) añadir(fechaValida(+m[3], +m[2], +m[1]));
    for (const m of linea.matchAll(reTxt)) añadir(fechaValida(+m[1], MESES[m[2].toLowerCase()], +m[3]));
    // Más permisivo (tickets): fecha pegada a otros números ("4899310/12/2026"), barras leídas como "|"
    // o "," y sin separador entre día y mes ("1012/2026"). Solo con año completo 20xx.
    const suelta = linea.replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, "0");
    const reSuelta = /(\d{2})\s?[\/\-\.|,]?\s?(\d{2})\s?[\/\-\.|,]\s?(20\d{2})(?!\d)/g;
    for (const m of suelta.matchAll(reSuelta)) {
      const f = fechaValida(+m[1], +m[2], +m[3]);
      if (f) candidatas.push({ ...f, puntos: puntos - 2 - (f.antigua ? 4 : 0) });
    }
  });

  if (!candidatas.length) return "";
  candidatas.sort((a, b) => b.puntos - a.puntos);
  const { d, m, y } = candidatas[0];
  const yy = y < 100 ? y + 2000 : y;
  return `${yy}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// Formas jurídicas españolas habituales (S.L., S.A., S.L.U., S.COOP., C.B., ...)
const FORMA = String.raw`(?:S\.?\s?L\.?\s?(?:U\.?|L\.?|N\.?\s?E\.?)?|S\.?\s?A\.?\s?(?:U\.?)?|S\.?\s?COOP\.?(?:\s?AND\.?)?|C\.?\s?B\.?|SOCIEDAD\s+(?:LIMITADA|AN[OÓ]NIMA|COOPERATIVA)(?:\s+UNIPERSONAL)?|S\.?\s?R\.?\s?L\.?|S\.?\s?P\.?\s?R\.?\s?L\.?|N\.?\s?V\.?|B\.?\s?V\.?(?:\s?B\.?\s?A\.?)?|S\.?\s?C\.?\s?R\.?\s?L\.?|A\.?\s?S\.?\s?B\.?\s?L\.?|V\.?\s?O\.?\s?F\.?|COMM\.?\s?V\.?)`;
const reForma = new RegExp(String.raw`(^|[\s,])${FORMA}(?=$|[\s,;:\-\)])`, "i");
const reHastaForma = new RegExp(String.raw`^(.*?(?:^|[\s,])${FORMA})(?=$|[\s,;:\-\)])`, "i");
const PREFIJOS = /^(raz[oó]n\s+social|emisor|proveedor|empresa|vendedor|datos\s+(del\s+)?emisor)\s*[:\-]?\s*/i;
const RUIDO = /factura|ticket|simplificad|n[ºo°]\s|nif|cif|tel[eé]?f|tlf|fecha|total|iva|base|importe|cliente|direcci|c\/|calle|avda|www\.|@|http|gracias|cambio|efectivo|tarjeta|hora|caja|mesa|cajer|atendid/i;

function limpiarNombre(s) {
  return s
    .replace(PREFIJOS, "")
    .replace(/[|_~=*«»"“”]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-.,:;]+|[\s\-,:;]+$/g, "")
    .trim()
    .toUpperCase()
    // en palabras de letras, un 0 es una O mal leída ("PABL0" -> "PABLO"); "2026" o "B41..." no se tocan
    .replace(/[A-ZÁÉÍÓÚÑÜ0]*[A-ZÁÉÍÓÚÑÜ][A-ZÁÉÍÓÚÑÜ0]*/g, (w) => w.replace(/0/g, "O"));
}

// Palabras que pueden formar parte de un nombre de empresa
const PALABRA_NOMBRE = /^[A-ZÁÉÍÓÚÑÜÇ0-9&][A-Za-zÁÉÍÓÚÑÜÇáéíóúñüç0-9&'’.\-]*,?$/;
const CONECTORES = /^(de|del|la|las|el|los|y|e|i|en|et|van|der|den)$/i;
const NO_NOMBRE = /^(FACTURA|FACTURADO|EMITIDA|EMITIDO|POR|CLIENTE|PROVEEDOR|EMISOR|RAZ[OÓ]N|SOCIAL|NIF|CIF|N\.?I\.?F\.?|C\.?I\.?F\.?|DATOS|FECHA|TEL[ÉE]?F?\.?|TLF|DOMICILIO|DIRECCI[OÓ]N|PARA|TICKET|NUM\.?|N[ºO°]|SR\.?|SRA\.?|FACTURE|FACTUUR|CLIENT|KLANT|TVA|BTW|VAT)[:.]?$/i;
const ETIQUETA_CLIENTE = /cliente|destinatario|facturar\s+a|datos\s+(del\s+)?cliente|bill\s+to|\bclient\b|klant|adresse\s+de\s+facturation|factuuradres|enviar\s+a|direcci[oó]n\s+de\s+env[ií]o/i;
const ETIQUETA_EMISOR = /raz[oó]n\s+social|\bemisor|proveedor|vendedor|datos\s+(del\s+)?emisor|fournisseur|leverancier|expedidor/i;
const REGISTRO = /registro\s+mercantil|reg\.?\s*merc|\bR\.\s?M\.|inscrit[ao]|tomo\s*\d|folio\s*\d|hoja\s*[A-Z]{1,2}-?\s?\d|\bRPM\b|\bRPR\b|\bKBO\b|\bBCE\b/i;
const CIF = /nif|cif|n\.i\.f|c\.i\.f|tva|btw|vat|\b[A-HJ-NP-SUVW]-?\d{7}[0-9A-J]\b|\bBE\s?0?\d{3}/i;
const reFormaG = new RegExp(String.raw`(^|[\s,])(${FORMA})(?=$|[\s,;:\-\)])`, "gi");

/** De lo que hay antes de la forma jurídica, se queda con las palabras que forman el nombre. */
function nombreAntesDeForma(antes) {
  const ws = antes.replace(PREFIJOS, "").trim().split(/\s+/).filter(Boolean);
  const nombre = [];
  for (let k = ws.length - 1; k >= 0 && nombre.length < 8; k--) {
    const w = ws[k];
    if (NO_NOMBRE.test(w)) break;
    if (PALABRA_NOMBRE.test(w) || (CONECTORES.test(w) && nombre.length)) nombre.unshift(w);
    else break;
  }
  // un conector en minúscula al principio sobra ("de"), pero "VAN DAMME" o "DE LA ROSA" son parte del nombre
  while (nombre.length && CONECTORES.test(nombre[0]) && nombre[0] === nombre[0].toLowerCase()) nombre.shift();
  return nombre.join(" ");
}

/** Líneas del bloque de datos del cliente (vosotros), para no confundirlas con el proveedor. */
function zonaCliente(lineas) {
  const zona = new Set();
  lineas.forEach((l, i) => {
    if (!ETIQUETA_CLIENTE.test(l)) return;
    for (let k = i; k < Math.min(lineas.length, i + 5); k++) {
      if (k > i && ETIQUETA_EMISOR.test(lineas[k])) break;
      zona.add(k);
    }
  });
  return zona;
}

/** Devuelve la razón social más probable del emisor o "". */
export function extraerRazonSocial(texto, empresasPropias = []) {
  const propias = empresasPropias.map((e) => e.trim().toUpperCase()).filter(Boolean);
  const esPropia = (s) => propias.some((p) => s.toUpperCase().includes(p));
  const lineas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const n = lineas.length;
  const cliente = zonaCliente(lineas);

  // 1) Nombres con forma jurídica (S.L., S.A., SRL, BV...), estén donde estén en la línea
  const candidatas = new Map(); // nombre -> puntos
  lineas.forEach((linea, i) => {
    for (const m of linea.matchAll(reFormaG)) {
      const antes = linea.slice(0, m.index + m[1].length);
      const base = nombreAntesDeForma(antes);
      if ((base.match(/[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g) || []).length < 3) continue;
      const nombre = limpiarNombre(`${base} ${m[2]}`);
      if (esPropia(nombre)) continue;

      let puntos = 0;
      if (i < 6) puntos += 8 - i;            // cabecera
      else if (i >= n - 6) puntos += 4;      // pie (registro mercantil, datos legales)
      const alrededor = lineas.slice(Math.max(0, i - 1), i + 3).join(" ");
      if (CIF.test(alrededor)) puntos += 5;
      if (REGISTRO.test(lineas.slice(i, i + 2).join(" "))) puntos += 10;
      if (ETIQUETA_EMISOR.test(lineas.slice(Math.max(0, i - 2), i + 1).join(" "))) puntos += 12;
      if (cliente.has(i)) puntos -= 30;
      if (/\d+[.,]\d{2}\b/.test(linea) && !CIF.test(linea)) puntos -= 6; // fila de conceptos/importes

      const previo = candidatas.get(nombre);
      candidatas.set(nombre, previo === undefined ? puntos : Math.max(previo, puntos) + 4); // repetido = más fiable
    }
  });
  if (candidatas.size) {
    const [nombre, puntos] = [...candidatas].sort((a, b) => b[1] - a[1])[0];
    if (puntos > -20) return nombre;
  }

  // 2) Sin forma jurídica (típico en tickets)
  const pareceNombre = (l, i) => {
    const letras = (l.match(/[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g) || []).length;
    const digitos = (l.match(/\d/g) || []).length;
    return letras >= 4 && digitos <= letras / 2 && !RUIDO.test(l) && !esPropia(l) && !cliente.has(i);
  };
  // 2a) la línea justo encima del CIF del emisor
  const iCif = lineas.findIndex((l, i) => i < 12 && !cliente.has(i) && /\b[A-HJ-NP-SUVW]-?\d{7}[0-9A-J]\b|\b\d{8}-?[A-Z]\b|\bBE\s?0?\d{3}/i.test(l));
  for (let k = iCif - 1; k >= Math.max(0, iCif - 3); k--) if (pareceNombre(lineas[k], k)) return limpiarNombre(lineas[k]);
  // 2b) la primera línea con pinta de nombre
  for (let i = 0; i < Math.min(8, n); i++) if (pareceNombre(lineas[i], i)) return limpiarNombre(lineas[i]);
  return "";
}

/** "AAAA-MM-DD" -> "DD-MM-AAAA" */
export function fechaParaNombre(iso) {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}

/** Quita caracteres no permitidos en OneDrive y arma "dd-mm-aaaa RAZON SOCIAL" (sin .pdf). */
export function nombreArchivo(razonSocial, fechaIso) {
  const limpio = razonSocial
    .replace(/[\\/:*?"<>|#%\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120)
    .trim();
  return `${fechaParaNombre(fechaIso)} ${limpio}`;
}
