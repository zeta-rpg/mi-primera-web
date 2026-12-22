// Generates the pixel-art PNG assets used by the page.
// Run from the project root: node tools/generar-pixelart.js
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const CARPETA_SALIDA = path.join(__dirname, "..", "assets");
const FIRMA_PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const COLORES = {
  blanco: "#f2f0ff",
  amarillo: "#ffd23f",
  amarilloClaro: "#fff4b0",
  amarilloOscuro: "#e0a800",
  marron: "#7a4b00",
  verde: "#8fe83a",
  verdeMedio: "#5fb52a",
  verdeOscuro: "#3d7a1f",
  montana: "#3b2a7a",
  montanaLuz: "#5b46a8",
  nieve: "#c9c2f0",
  edificio: "#5a3fb0",
  edificioLuz: "#7a5fd0",
  ventanaApagada: "#3b2a7a",
  piso: "#2b1f55",
  pisoOscuro: "#1c1540",
};

// ---------- PNG encoding ----------

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = TABLA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloquePng(tipo, datos) {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, "ascii"), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

function codificarPng({ ancho, alto, pixeles }) {
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera[8] = 8; // bit depth
  cabecera[9] = 6; // RGBA
  const bytesPorFila = ancho * 4 + 1;
  const filas = Buffer.alloc(bytesPorFila * alto);
  for (let y = 0; y < alto; y += 1) {
    pixeles.copy(filas, y * bytesPorFila + 1, y * ancho * 4, (y + 1) * ancho * 4);
  }
  return Buffer.concat([
    FIRMA_PNG,
    bloquePng("IHDR", cabecera),
    bloquePng("IDAT", zlib.deflateSync(filas)),
    bloquePng("IEND", Buffer.alloc(0)),
  ]);
}

// ---------- Drawing helpers ----------

function crearLienzo(ancho, alto) {
  return { ancho, alto, pixeles: Buffer.alloc(ancho * alto * 4) };
}

function pintar(lienzo, x, y, hex) {
  if (x < 0 || y < 0 || x >= lienzo.ancho || y >= lienzo.alto) return;
  const i = (y * lienzo.ancho + x) * 4;
  lienzo.pixeles[i] = parseInt(hex.slice(1, 3), 16);
  lienzo.pixeles[i + 1] = parseInt(hex.slice(3, 5), 16);
  lienzo.pixeles[i + 2] = parseInt(hex.slice(5, 7), 16);
  lienzo.pixeles[i + 3] = 255;
}

function rectangulo(lienzo, x, y, ancho, alto, hex) {
  for (let dy = 0; dy < alto; dy += 1) {
    for (let dx = 0; dx < ancho; dx += 1) pintar(lienzo, x + dx, y + dy, hex);
  }
}

// Deterministic random numbers, so every run draws the same art.
function crearAleatorio(semilla) {
  let estado = semilla;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Assets ----------

function dibujarCielo() {
  const lienzo = crearLienzo(50, 76);
  const azar = crearAleatorio(7);
  for (let i = 0; i < 12; i += 1) {
    const color = azar() < 0.3 ? COLORES.amarillo : COLORES.blanco;
    pintar(lienzo, Math.floor(azar() * 50), Math.floor(azar() * 76), color);
  }
  // One bright cross-shaped star.
  [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => pintar(lienzo, 24 + dx, 30 + dy, COLORES.blanco));
  return lienzo;
}

function dibujarMontanas() {
  const ancho = 60;
  const alto = 36;
  const lienzo = crearLienzo(ancho, alto);
  for (let x = 0; x < ancho; x += 1) {
    const angulo = (2 * Math.PI * x) / ancho;
    const altura = Math.round(18 + 8 * Math.sin(angulo) + 5 * Math.sin(3 * angulo + 1));
    const cima = alto - altura;
    rectangulo(lienzo, x, cima, 1, altura, COLORES.montana);
    pintar(lienzo, x, cima, altura > 26 ? COLORES.nieve : COLORES.montanaLuz);
    if (altura > 26) pintar(lienzo, x, cima + 1, COLORES.nieve);
  }
  return lienzo;
}

function dibujarEdificio(lienzo, azar, { x, ancho, altura }) {
  const cima = lienzo.alto - altura;
  rectangulo(lienzo, x, cima, ancho, altura, COLORES.edificio);
  rectangulo(lienzo, x, cima, ancho, 1, COLORES.edificioLuz);
  for (let y = cima + 2; y < lienzo.alto - 2; y += 3) {
    for (let vx = x + 2; vx < x + ancho - 1; vx += 3) {
      const sorteo = azar();
      const color = sorteo < 0.25 ? COLORES.amarillo : sorteo < 0.4 ? COLORES.verde : COLORES.ventanaApagada;
      pintar(lienzo, vx, y, color);
    }
  }
}

function dibujarCiudad() {
  const lienzo = crearLienzo(40, 28);
  const azar = crearAleatorio(21);
  dibujarEdificio(lienzo, azar, { x: 3, ancho: 12, altura: 17 });
  dibujarEdificio(lienzo, azar, { x: 21, ancho: 11, altura: 25 });
  rectangulo(lienzo, 26, 0, 1, 3, COLORES.edificioLuz); // antenna
  pintar(lienzo, 26, 0, COLORES.amarillo);
  return lienzo;
}

function dibujarPiso() {
  const lienzo = crearLienzo(8, 14);
  rectangulo(lienzo, 0, 0, 8, 14, COLORES.piso);
  rectangulo(lienzo, 0, 0, 8, 2, COLORES.verde);
  [1, 4, 6].forEach((x) => pintar(lienzo, x, 1, COLORES.verdeMedio));
  [0, 3, 5].forEach((x) => pintar(lienzo, x, 2, COLORES.verdeOscuro));
  [[2, 6], [6, 9], [1, 11], [4, 12]].forEach(([x, y]) => pintar(lienzo, x, y, COLORES.pisoOscuro));
  [[5, 5], [3, 9]].forEach(([x, y]) => pintar(lienzo, x, y, COLORES.montana));
  return lienzo;
}

function esInterior(dx, dy, radioX, radioY) {
  return (dx / radioX) ** 2 + (dy / radioY) ** 2 <= 1;
}

function dibujarMoneda() {
  const lado = 12;
  const radiosX = [5.5, 3.5, 1.2, 3.5]; // spin frames
  const lienzo = crearLienzo(lado * radiosX.length, lado);
  radiosX.forEach((radioX, cuadro) => {
    for (let y = 0; y < lado; y += 1) {
      for (let x = 0; x < lado; x += 1) {
        const dx = x + 0.5 - lado / 2;
        const dy = y + 0.5 - lado / 2;
        if (!esInterior(dx, dy, radioX, 5.5)) continue;
        const esBorde = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([vx, vy]) => !esInterior(dx + vx, dy + vy, radioX, 5.5));
        const color = esBorde
          ? COLORES.marron
          : dx < -radioX * 0.3 && dy < 0
            ? COLORES.amarilloClaro
            : dx > radioX * 0.4
              ? COLORES.amarilloOscuro
              : COLORES.amarillo;
        pintar(lienzo, cuadro * lado + x, y, color);
      }
    }
  });
  return lienzo;
}

const RECURSOS = {
  "cielo.png": dibujarCielo,
  "montanas.png": dibujarMontanas,
  "ciudad.png": dibujarCiudad,
  "piso.png": dibujarPiso,
  "moneda.png": dibujarMoneda,
};

fs.mkdirSync(CARPETA_SALIDA, { recursive: true });
Object.entries(RECURSOS).forEach(([nombre, dibujar]) => {
  fs.writeFileSync(path.join(CARPETA_SALIDA, nombre), codificarPng(dibujar()));
});
process.stdout.write(`Generated ${Object.keys(RECURSOS).length} files in assets/\n`);
