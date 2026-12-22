// =====================================================================
// script.js — La lógica del "juego": mover a Bit, mover la cámara,
// detectar la moneda y abrir la ficha RPG.
//
// Idea general (así funcionan casi todos los juegos):
//   1. Guardamos el ESTADO del mundo en un objeto (dónde está Bit, etc.).
//   2. En cada cuadro (~60 veces por segundo) calculamos el estado nuevo
//      a partir del anterior y de las teclas apretadas.
//   3. DIBUJAMOS en pantalla ese estado.
// Separar "calcular" de "dibujar" hace que el código sea fácil de entender.
// =====================================================================

// ---------- Constantes: valores fijos que configuran el juego ----------
// Usar nombres en lugar de números sueltos ("números mágicos") hace que
// el código se lea solo y que cambiar un valor sea tocar una sola línea.
const VELOCIDAD = 240; // Píxeles que avanza Bit por segundo.
const ANCHO_MUNDO = 3000; // Largo total del mundo en píxeles (más que la pantalla).
const DT_MAXIMO = 0.05; // Tope de tiempo entre cuadros: si la pestaña estuvo
//                         oculta, evita que Bit "teletransporte" de golpe.
const TECLAS_MOVIMIENTO = { ArrowLeft: -1, ArrowRight: 1 }; // Tecla → dirección.
const MONEDA_X = 900; // Posición fija de la moneda dentro del mundo.
const DISTANCIA_INTERACCION = 70; // Qué tan cerca (en px) hay que estar de la moneda.
const MAXIMO_STAT = 5; // Valor máximo de cada barra de habilidad.

// Datos de la ficha. Para agregar una habilidad, basta con sumar una línea.
const STATS = [
  { nombre: "Terminal", valor: 3 },
  { nombre: "Neovim", valor: 2 },
  { nombre: "Git", valor: 2 },
  { nombre: "HTML", valor: 1 },
];

// ---------- Referencias al HTML ----------
// querySelector busca un elemento con un selector CSS ("#id" = por id).
// Los buscamos una sola vez y los guardamos, porque buscar en cada cuadro
// sería trabajo repetido.
const bit = document.querySelector("#bit");
const moneda = document.querySelector("#moneda");
const ficha = document.querySelector("#ficha");
const listaStats = document.querySelector("#stats");
const escena = document.querySelector("#escena");
const controles = document.querySelector("#controles");

// matchMedia permite preguntarle al navegador por preferencias del usuario.
// "prefers-reduced-motion" indica que la persona pidió menos animaciones
// (por ejemplo, porque el movimiento le produce mareo). Guardamos la consulta
// (no solo el resultado) para poder reaccionar si cambia mientras la página
// está abierta.
const consultaMovimientoReducido = window.matchMedia("(prefers-reduced-motion: reduce)");

// ---------- Variables: valores que cambian mientras se juega ----------
let estado = { x: 150, direccion: 1, caminando: false }; // Estado de Bit.
let teclas = new Set(); // Teclas de movimiento apretadas ahora (Set = sin repetidos).
let anchoVista = 0; // Ancho visible de la escena.
let anchoBit = 0;
let anchoMoneda = 0;
let controlesVisibles = true;
let cercaDeMoneda = false;
let ultimoTiempo = performance.now(); // Momento del cuadro anterior (en ms).
let capas = []; // Datos de cada capa del fondo (parallax).
let hayQueDibujar = true; // Avisa que algo cambió y la pantalla debe redibujarse.

// ---------- Funciones auxiliares ----------

// Mantiene un número dentro de un rango. Ej: limitar(12, 0, 10) → 10.
function limitar(valor, minimo, maximo) {
  return Math.min(Math.max(valor, minimo), maximo);
}

// Crea un elemento <li> con una barra de progreso para una habilidad.
// `orden` es la posición en la lista: sirve para que cada barra se llene
// un poquito después que la anterior (ver --orden en style.css).
// Nota: usamos innerHTML porque los datos son nuestros (la constante STATS).
// Si algún día vinieran de un usuario o de internet, habría que usar
// textContent para evitar inyección de código (XSS).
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

// Lee la configuración de una capa del fondo:
//   - factor: qué tan rápido se mueve respecto de la cámara. Las capas
//     lejanas se mueven poco y las cercanas mucho: eso crea la ilusión
//     de profundidad llamada "parallax".
//   - tile: ancho de la imagen que se repite. Lo usamos para "dar la vuelta"
//     al desplazamiento y que el fondo parezca infinito.
// Si el usuario pidió menos movimiento, las capas decorativas quedan quietas
// (el piso sigue moviéndose para que se note que Bit avanza).
function leerCapa(elemento) {
  const esDecorativa = elemento.id !== "capa-piso";
  const tile = parseFloat(getComputedStyle(elemento).getPropertyValue("--tile")) || 1;
  const quieta = consultaMovimientoReducido.matches && esDecorativa;
  const factor = quieta ? 0 : Number(elemento.dataset.factor);
  return { elemento, factor, tile };
}

// Mide los tamaños reales en pantalla. Se llama al inicio y cada vez que
// cambia algo que afecta las medidas (tamaño de ventana, preferencias).
function medir() {
  anchoVista = escena.clientWidth;
  anchoBit = bit.offsetWidth;
  anchoMoneda = moneda.offsetWidth;
  capas = Array.from(document.querySelectorAll(".capa"), leerCapa);
  hayQueDibujar = true;
}

// Oculta el cartel de controles la primera vez que el jugador se mueve.
function ocultarControles() {
  if (!controlesVisibles) return; // Si ya está oculto, no hacemos nada.
  controlesVisibles = false;
  controles.classList.add("oculto"); // El CSS de .oculto hace la animación.
}

// Compara los centros de Bit y de la moneda para saber si están cerca.
function estaCercaDeMoneda(x) {
  const centroBit = x + anchoBit / 2;
  const centroMoneda = MONEDA_X + anchoMoneda / 2;
  return Math.abs(centroBit - centroMoneda) < DISTANCIA_INTERACCION;
}

// Solo toca el HTML cuando la cercanía CAMBIA (no en cada cuadro).
// Tocar el DOM es de lo más costoso en el navegador, así que lo evitamos.
function actualizarCercania(cerca) {
  if (cerca === cercaDeMoneda) return;
  cercaDeMoneda = cerca;
  moneda.classList.toggle("cerca", cerca); // Muestra/oculta el aviso "Enter".
}

// Abre la ficha (un <dialog>) si Bit está junto a la moneda.
function abrirFicha() {
  if (!cercaDeMoneda || ficha.open) return;
  teclas = new Set(); // Soltamos todas las teclas para que Bit no siga caminando.
  ficha.showModal(); // showModal bloquea el resto de la página y Esc la cierra.
}

// ---------- Lógica del juego ----------

// Calcula el estado NUEVO a partir del anterior. No modifica `anterior`:
// devuelve un objeto nuevo. A esto se le llama "función pura": con las
// mismas entradas siempre da la misma salida, y es fácil de probar.
//   - teclasActivas: las teclas apretadas.
//   - dt ("delta time"): segundos desde el cuadro anterior. Multiplicar la
//     velocidad por dt hace que Bit avance igual en pantallas de 60 Hz o 144 Hz.
function calcularEstado(anterior, teclasActivas, dt) {
  // Sumamos las direcciones: ← da -1, → da +1, ambas a la vez dan 0.
  const eje = [...teclasActivas].reduce((suma, tecla) => suma + TECLAS_MOVIMIENTO[tecla], 0);
  if (eje === 0) {
    // Sin movimiento: si estaba caminando, ahora se detiene. Si ya estaba
    // quieto, devolvemos el MISMO objeto para indicar "nada cambió".
    return anterior.caminando ? { ...anterior, caminando: false } : anterior;
  }
  // Nueva posición, sin salirse de los bordes del mundo.
  const x = limitar(anterior.x + eje * VELOCIDAD * dt, 0, ANCHO_MUNDO - anchoBit);
  return { x, direccion: eje, caminando: x !== anterior.x };
}

// Pasa el estado a la pantalla.
// La "cámara" es la parte del mundo que se ve. Intenta mantener a Bit
// centrado, pero no se pasa de los bordes del mundo.
function dibujar({ x, direccion, caminando }) {
  const camaraMaxima = Math.max(0, ANCHO_MUNDO - anchoVista);
  const camara = limitar(x + anchoBit / 2 - anchoVista / 2, 0, camaraMaxima);

  // translateX mueve sin recalcular el diseño de la página (es muy rápido).
  // scaleX(-1) refleja la imagen para que Bit mire hacia la izquierda.
  bit.style.transform = `translateX(${x - camara}px) scaleX(${direccion})`;
  bit.classList.toggle("caminando", caminando); // Activa la animación de pasos.
  moneda.style.transform = `translateX(${MONEDA_X - camara}px)`;

  capas.forEach(({ elemento, factor, tile }) => {
    // El operador % (resto) hace que el desplazamiento vuelva a 0 al llegar
    // al ancho de la imagen. Como la imagen se repite, el salto no se nota.
    const desplazamiento = (camara * factor) % tile;
    elemento.style.transform = `translateX(${-desplazamiento}px)`;
  });
}

// El "bucle de juego". requestAnimationFrame le pide al navegador que llame
// a esta función justo antes de pintar el próximo cuadro, y le pasa la hora
// actual (`ahora`). Al final se vuelve a pedir a sí misma: así se repite
// para siempre, sincronizada con la pantalla.
function bucle(ahora) {
  const dt = limitar((ahora - ultimoTiempo) / 1000, 0, DT_MAXIMO); // ms → s
  ultimoTiempo = ahora;

  const nuevoEstado = calcularEstado(estado, teclas, dt);
  // Optimización: si nada cambió, no redibujamos. Así no gastamos batería
  // escribiendo los mismos estilos 60 veces por segundo con Bit quieto.
  if (nuevoEstado !== estado || hayQueDibujar) {
    estado = nuevoEstado;
    actualizarCercania(estaCercaDeMoneda(estado.x));
    dibujar(estado);
    hayQueDibujar = false;
  }
  requestAnimationFrame(bucle);
}

// ---------- Eventos: reaccionar a lo que hace el usuario ----------

// keydown = se apretó una tecla.
document.addEventListener("keydown", (evento) => {
  if (ficha.open) return; // Con la ficha abierta, el juego no recibe teclas.
  if (evento.key === "Enter") {
    if (!cercaDeMoneda) return;
    evento.preventDefault(); // Evita que Enter haga además su acción normal.
    abrirFicha();
    return;
  }
  if (!(evento.key in TECLAS_MOVIMIENTO)) return; // Ignoramos otras teclas.
  evento.preventDefault(); // Evita que las flechas hagan scroll en la página.
  teclas = new Set(teclas).add(evento.key); // Copia nueva con la tecla agregada.
  ocultarControles();
});

// keyup = se soltó una tecla. Creamos un Set nuevo sin esa tecla.
document.addEventListener("keyup", (evento) => {
  teclas = new Set([...teclas].filter((tecla) => tecla !== evento.key));
});

// blur = la ventana perdió el foco (ej. Alt+Tab). Como el keyup ocurriría
// en otra ventana y nunca nos llegaría, soltamos todo para que Bit no
// quede caminando solo.
window.addEventListener("blur", () => {
  teclas = new Set();
});

// Si cambia el tamaño de la ventana o la preferencia de movimiento,
// volvemos a medir.
window.addEventListener("resize", medir);
consultaMovimientoReducido.addEventListener("change", medir);

// Hacer clic en la moneda también abre la ficha (si estás cerca).
moneda.addEventListener("click", abrirFicha);

// ---------- Arranque ----------
// Convertimos cada dato de STATS en un <li> y los ponemos en la lista.
listaStats.replaceChildren(...STATS.map(crearStat));
medir();
// Primer dibujo inmediato: Bit aparece en su lugar sin esperar al primer cuadro.
dibujar(estado);
requestAnimationFrame(bucle); // ¡Empieza el juego!
