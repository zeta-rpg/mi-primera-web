const VELOCIDAD = 240; // px por segundo
const ANCHO_MUNDO = 3000; // px
const DT_MAXIMO = 0.05; // evita saltos al volver a la pestaña
const TECLAS_MOVIMIENTO = { ArrowLeft: -1, ArrowRight: 1 };
const MONEDA_X = 900; // posición de la moneda en el mundo
const DISTANCIA_INTERACCION = 70; // px entre centros
const MAXIMO_STAT = 5;
const STATS = [
  { nombre: "Terminal", valor: 3 },
  { nombre: "Neovim", valor: 2 },
  { nombre: "Git", valor: 2 },
  { nombre: "HTML", valor: 1 },
];

const bit = document.querySelector("#bit");
const moneda = document.querySelector("#moneda");
const ficha = document.querySelector("#ficha");
const listaStats = document.querySelector("#stats");
const escena = document.querySelector("#escena");
const controles = document.querySelector("#controles");
const reducirMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let estado = { x: 150, direccion: 1, caminando: false };
let teclas = new Set();
let anchoVista = 0;
let anchoBit = 0;
let anchoMoneda = 0;
let controlesVisibles = true;
let cercaDeMoneda = false;
let ultimoTiempo = performance.now();
let capas = [];

function limitar(valor, minimo, maximo) {
  return Math.min(Math.max(valor, minimo), maximo);
}

function crearStat({ nombre, valor }, orden) {
  const item = document.createElement("li");
  item.className = "stat";
  item.innerHTML = `
    <span>${nombre}</span>
    <div class="barra" role="meter" aria-label="${nombre}"
         aria-valuemin="0" aria-valuemax="${MAXIMO_STAT}" aria-valuenow="${valor}">
      <div class="barra-relleno" style="--progreso: ${valor / MAXIMO_STAT}; --orden: ${orden}"></div>
    </div>
    <span>${valor}/${MAXIMO_STAT}</span>`;
  return item;
}

function leerCapa(elemento) {
  const esDecorativa = elemento.id !== "capa-piso";
  const tile = parseFloat(getComputedStyle(elemento).getPropertyValue("--tile")) || 1;
  const factor = reducirMovimiento && esDecorativa ? 0 : Number(elemento.dataset.factor);
  return { elemento, factor, tile };
}

function medir() {
  anchoVista = escena.clientWidth;
  anchoBit = bit.offsetWidth;
  anchoMoneda = moneda.offsetWidth;
  capas = Array.from(document.querySelectorAll(".capa"), leerCapa);
}

function ocultarControles() {
  if (!controlesVisibles) return;
  controlesVisibles = false;
  controles.classList.add("oculto");
}

function estaCercaDeMoneda(x) {
  const centroBit = x + anchoBit / 2;
  const centroMoneda = MONEDA_X + anchoMoneda / 2;
  return Math.abs(centroBit - centroMoneda) < DISTANCIA_INTERACCION;
}

function actualizarCercania(cerca) {
  if (cerca === cercaDeMoneda) return;
  cercaDeMoneda = cerca;
  moneda.classList.toggle("cerca", cerca);
}

function abrirFicha() {
  if (!cercaDeMoneda || ficha.open) return;
  teclas = new Set();
  ficha.showModal();
}

function calcularEstado(anterior, teclasActivas, dt) {
  const eje = [...teclasActivas].reduce((suma, tecla) => suma + TECLAS_MOVIMIENTO[tecla], 0);
  if (eje === 0) return anterior.caminando ? { ...anterior, caminando: false } : anterior;
  const x = limitar(anterior.x + eje * VELOCIDAD * dt, 0, ANCHO_MUNDO - anchoBit);
  return { x, direccion: eje, caminando: x !== anterior.x };
}

function dibujar({ x, direccion, caminando }) {
  const camaraMaxima = Math.max(0, ANCHO_MUNDO - anchoVista);
  const camara = limitar(x + anchoBit / 2 - anchoVista / 2, 0, camaraMaxima);
  bit.style.transform = `translateX(${x - camara}px) scaleX(${direccion})`;
  if (bit.classList.contains("caminando") !== caminando) bit.classList.toggle("caminando", caminando);
  moneda.style.transform = `translateX(${MONEDA_X - camara}px)`;
  capas.forEach(({ elemento, factor, tile }) => {
    const desplazamiento = (camara * factor) % tile;
    elemento.style.transform = `translateX(${-desplazamiento}px)`;
  });
}

function bucle(ahora) {
  const dt = limitar((ahora - ultimoTiempo) / 1000, 0, DT_MAXIMO);
  ultimoTiempo = ahora;
  estado = calcularEstado(estado, teclas, dt);
  actualizarCercania(estaCercaDeMoneda(estado.x));
  dibujar(estado);
  requestAnimationFrame(bucle);
}

document.addEventListener("keydown", (evento) => {
  if (ficha.open) return;
  if (evento.key === "Enter") {
    if (!cercaDeMoneda) return;
    evento.preventDefault();
    abrirFicha();
    return;
  }
  if (!(evento.key in TECLAS_MOVIMIENTO)) return;
  evento.preventDefault();
  teclas = new Set(teclas).add(evento.key);
  ocultarControles();
});

document.addEventListener("keyup", (evento) => {
  teclas = new Set([...teclas].filter((tecla) => tecla !== evento.key));
});

window.addEventListener("blur", () => {
  teclas = new Set();
});

window.addEventListener("resize", medir);

moneda.addEventListener("click", abrirFicha);

listaStats.replaceChildren(...STATS.map(crearStat));
medir();
requestAnimationFrame(bucle);
