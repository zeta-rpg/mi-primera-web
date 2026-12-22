// =====================================================================
// generar-pixelart.js — Dibuja con código las imágenes PNG de la escena
// (cielo, montañas, ciudad, piso y moneda) y las guarda en assets/.
//
// Este archivo NO corre en el navegador: es una herramienta que corre en
// Node.js (JavaScript en la terminal). Ejecútalo desde la raíz del proyecto:
//   node tools/generar-pixelart.js
//
// ¿Por qué dibujar con código y no con un programa de dibujo? Porque así
// las imágenes son reproducibles: cambias un color o un tamaño aquí, vuelves
// a ejecutar el script y obtienes exactamente el mismo resultado cada vez.
// No usa librerías externas: escribe el formato PNG "a mano".
// =====================================================================

// Módulos que ya trae Node.js (el prefijo "node:" lo deja claro):
const fs = require("node:fs"); // fs = file system: leer y escribir archivos.
const path = require("node:path"); // Arma rutas de carpetas sin errores de "/".
const zlib = require("node:zlib"); // Compresión: PNG guarda los píxeles comprimidos.

// __dirname es la carpeta de ESTE archivo (tools/). ".." sube un nivel.
const CARPETA_SALIDA = path.join(__dirname, "..", "assets");
// Todo archivo PNG empieza con estos 8 bytes: es su "firma" o DNI.
const FIRMA_PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Paleta de colores en hexadecimal (#RRGGBB: rojo, verde, azul).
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

// ---------- Codificación PNG ----------
// Un PNG es: firma + una serie de "bloques" (chunks). Cada bloque tiene
// largo, tipo (4 letras), datos y un CRC. Usamos tres bloques:
//   IHDR → cabecera (ancho, alto, tipo de color)
//   IDAT → los píxeles comprimidos
//   IEND → marca el final del archivo

// El CRC es un número de control: si un byte se corrompe, el CRC no coincide
// y el programa que abre la imagen lo detecta. Esta tabla precalcula
// valores para que calcular el CRC sea rápido (algoritmo estándar CRC-32).
const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

// Calcula el CRC-32 de un conjunto de bytes usando la tabla de arriba.
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = TABLA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Arma un bloque PNG: [largo (4 bytes)] [tipo + datos] [CRC (4 bytes)].
// "BE" (big-endian) significa que el byte más importante va primero,
// como exige el formato PNG.
function bloquePng(tipo, datos) {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, "ascii"), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

// Convierte un lienzo (lista de píxeles) en los bytes de un archivo PNG.
function codificarPng({ ancho, alto, pixeles }) {
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera[8] = 8; // Profundidad: 8 bits por canal (valores de 0 a 255).
  cabecera[9] = 6; // Tipo de color 6 = RGBA (rojo, verde, azul y transparencia).
  // PNG exige que cada fila empiece con 1 byte de "filtro". Lo dejamos en 0
  // (sin filtro), por eso cada fila ocupa ancho × 4 bytes + 1.
  const bytesPorFila = ancho * 4 + 1;
  const filas = Buffer.alloc(bytesPorFila * alto);
  // Copiamos cada fila de píxeles dejando ese primer byte libre.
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

// ---------- Herramientas de dibujo ----------

// Un "lienzo" vacío: cada píxel ocupa 4 bytes (R, G, B, A).
// Buffer.alloc lo llena de ceros, o sea, todo transparente.
function crearLienzo(ancho, alto) {
  return { ancho, alto, pixeles: Buffer.alloc(ancho * alto * 4) };
}

// Pinta un píxel. Los píxeles se guardan en una sola fila larga, así que
// la posición (x, y) se convierte en un índice: (y × ancho + x) × 4.
// parseInt(..., 16) convierte el texto hexadecimal "ff" en el número 255.
function pintar(lienzo, x, y, hex) {
  if (x < 0 || y < 0 || x >= lienzo.ancho || y >= lienzo.alto) return; // Fuera del lienzo: ignorar.
  const i = (y * lienzo.ancho + x) * 4;
  lienzo.pixeles[i] = parseInt(hex.slice(1, 3), 16);
  lienzo.pixeles[i + 1] = parseInt(hex.slice(3, 5), 16);
  lienzo.pixeles[i + 2] = parseInt(hex.slice(5, 7), 16);
  lienzo.pixeles[i + 3] = 255; // Alfa 255 = totalmente opaco.
}

// Rellena un rectángulo pintando píxel por píxel (dos bucles: filas y columnas).
function rectangulo(lienzo, x, y, ancho, alto, hex) {
  for (let dy = 0; dy < alto; dy += 1) {
    for (let dx = 0; dx < ancho; dx += 1) pintar(lienzo, x + dx, y + dy, hex);
  }
}

// Números "aleatorios" predecibles (algoritmo mulberry32).
// Math.random() da valores distintos en cada ejecución; esta función, en
// cambio, siempre da la MISMA secuencia para la misma "semilla". Así las
// estrellas y ventanas quedan siempre en el mismo lugar.
// Devuelve una función: cada vez que la llamas da un número entre 0 y 1.
function crearAleatorio(semilla) {
  let estado = semilla;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Las imágenes ----------
// Cada función crea un lienzo, lo dibuja y lo devuelve.
// Los tamaños son pequeños a propósito: el CSS los amplía ×4.

// Cielo: fondo transparente con 12 estrellas al azar (30% amarillas).
function dibujarCielo() {
  const lienzo = crearLienzo(50, 76);
  const azar = crearAleatorio(7);
  for (let i = 0; i < 12; i += 1) {
    const color = azar() < 0.3 ? COLORES.amarillo : COLORES.blanco;
    pintar(lienzo, Math.floor(azar() * 50), Math.floor(azar() * 76), color);
  }
  // Una estrella brillante con forma de cruz: el centro y sus 4 vecinos.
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

// Un edificio: bloque de color, una línea clara en el techo y ventanas
// cada 3 píxeles. Cada ventana se sortea: 25% amarilla, 15% verde, resto apagada.
// Un edificio: bloque de color, una línea clara en el techo y ventanas
// cada 3 píxeles. Cada ventana se sortea: 25% amarilla, 15% verde, resto apagada.
// En imágenes, y = 0 es ARRIBA: por eso la cima es "alto - altura".
function dibujarEdificio(lienzo, azar, { x, ancho, altura }) {
  const cima = lienzo.alto - altura; // En imágenes, y = 0 es ARRIBA.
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

// Ciudad: dos edificios y una antena con luz en la punta.
function dibujarCiudad() {
  const lienzo = crearLienzo(40, 28);
  const azar = crearAleatorio(21);
  dibujarEdificio(lienzo, azar, { x: 3, ancho: 12, altura: 17 });
  dibujarEdificio(lienzo, azar, { x: 21, ancho: 11, altura: 25 });
  rectangulo(lienzo, 26, 0, 1, 3, COLORES.edificioLuz); // Antena.
  pintar(lienzo, 26, 0, COLORES.amarillo); // Luz de la antena.
  return lienzo;
}

// Piso: tierra oscura con una franja de pasto arriba y algunas piedritas.
// Las listas de coordenadas [x, y] marcan píxeles sueltos de detalle.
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

// ¿El punto (dx, dy) cae dentro de una elipse? Es la fórmula de la elipse:
// (x/a)² + (y/b)² ≤ 1. Con radioX = radioY sería un círculo.
function esInterior(dx, dy, radioX, radioY) {
  return (dx / radioX) ** 2 + (dy / radioY) ** 2 <= 1;
}

// Moneda: 4 cuadros de 12×12 uno al lado del otro (sprite sheet).
// En cada cuadro la elipse es más angosta: así, al pasarlos rápido,
// parece que la moneda gira (de frente → de canto → de frente).
function dibujarMoneda() {
  const lado = 12;
  const radiosX = [5.5, 3.5, 1.2, 3.5]; // Ancho de la moneda en cada cuadro del giro.
  const lienzo = crearLienzo(lado * radiosX.length, lado);
  radiosX.forEach((radioX, cuadro) => {
    for (let y = 0; y < lado; y += 1) {
      for (let x = 0; x < lado; x += 1) {
        // Distancia al centro del cuadro (+0.5 = medimos desde el centro del píxel).
        const dx = x + 0.5 - lado / 2;
        const dy = y + 0.5 - lado / 2;
        if (!esInterior(dx, dy, radioX, 5.5)) continue; // Fuera de la moneda.
        // Es borde si algún vecino (arriba, abajo, izquierda, derecha) queda afuera.
        const esBorde = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([vx, vy]) => !esInterior(dx + vx, dy + vy, radioX, 5.5));
        // Color según la zona: borde marrón, brillo arriba a la izquierda,
        // sombra a la derecha y amarillo en el resto.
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

// ---------- Programa principal ----------
// Tabla "nombre de archivo → función que lo dibuja". Para agregar una
// imagen nueva, se escribe su función y se suma una línea aquí.
const RECURSOS = {
  "cielo.png": dibujarCielo,
  "montanas.png": dibujarMontanas,
  "ciudad.png": dibujarCiudad,
  "piso.png": dibujarPiso,
  "moneda.png": dibujarMoneda,
};

// Crea la carpeta assets/ si no existe (recursive: no falla si ya está).
fs.mkdirSync(CARPETA_SALIDA, { recursive: true });
// Para cada imagen: dibujarla, convertirla a PNG y guardarla en disco.
Object.entries(RECURSOS).forEach(([nombre, dibujar]) => {
  fs.writeFileSync(path.join(CARPETA_SALIDA, nombre), codificarPng(dibujar()));
});
process.stdout.write(`Generated ${Object.keys(RECURSOS).length} files in assets/\n`);
