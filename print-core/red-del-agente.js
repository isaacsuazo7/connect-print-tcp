"use strict";
// Qué IP de esta PC es "la del local" y desde dónde llama quien pregunta. Funciones puras.

/** "::ffff:10.0.30.50" → "10.0.30.50" */
function ipDelCliente(direccionRemota) {
  return String(direccionRemota || "").replace(/^::ffff:/, "");
}

const LOOPBACK = new Set(["127.0.0.1", "::1"]);
const esLoopback = (ip) => LOOPBACK.has(ipDelCliente(ip)) || ipDelCliente(ip).startsWith("127.");

const prefijo24 = (ip) => ip.split(".").slice(0, 3).join(".");
const esLinkLocal = (ip) => ip.startsWith("169.254.");

/**
 * La IP del local entre las de la PC (la que la nube guarda como servidor de impresión de las cajas y
 * la que usan las tablets). Una PC puede tener Wi-Fi + VPN: gana la red donde están las impresoras.
 * Sin impresoras conocidas, la primera que no sea link-local.
 * @param {string[]} ipsDeLaPc
 * @param {string[]} ipsDeImpresoras
 * @returns {string | null}
 */
function ipPrincipal(ipsDeLaPc, ipsDeImpresoras) {
  const candidatas = ipsDeLaPc.filter((ip) => !esLinkLocal(ip));
  if (candidatas.length === 0) return null;
  const conteo = (ip) => ipsDeImpresoras.filter((i) => i && prefijo24(i) === prefijo24(ip)).length;
  const ordenadas = [...candidatas].sort((a, b) => conteo(b) - conteo(a));
  return ordenadas[0];
}

/**
 * ¿El pedido viene de esta misma PC? OBS-14 (QA 19-nov, decisión del 20-nov): solo imprime la PC del
 * servicio (las tablets usan la APK, que imprime directo). Desde esta PC el POS puede llegar por 127.0.0.1
 * o por una IP de la propia PC (la IP pegada en Servidor de impresoras, la app de escritorio): las dos valen.
 * @param {string} direccionRemota req.socket.remoteAddress
 * @param {string[]} ipsDeLaPc
 */
function esDeEstaPc(direccionRemota, ipsDeLaPc) {
  return esLoopback(direccionRemota) || ipsDeLaPc.includes(ipDelCliente(direccionRemota));
}

const esIPv4 = (ip) => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip);
const esPrivada = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);

/**
 * ¿El pedido viene de esta PC o de otro equipo de su misma red local (mismo /24, red privada)?
 * Corrige OBS-14, que dejaba afuera a las cajas y tablets que imprimen a través de la PC del servicio
 * (9-dic, CIMA y Nómada: "ninguna caja se conecta"). Sigue sin aceptar IPs de otras redes ni públicas.
 * shortcut: solo /24, no lee la máscara real; si un local usa una red más ancha (/23, /16) hay que leerla.
 * @param {string} direccionRemota req.socket.remoteAddress
 * @param {string[]} ipsDeLaPc
 */
function esDeLaRedLocal(direccionRemota, ipsDeLaPc) {
  if (esDeEstaPc(direccionRemota, ipsDeLaPc)) return true;
  const ip = ipDelCliente(direccionRemota);
  if (!esIPv4(ip)) return false;
  return ipsDeLaPc.some((propia) => esIPv4(propia) && esPrivada(propia) && prefijo24(propia) === prefijo24(ip));
}

module.exports = { ipDelCliente, esLoopback, ipPrincipal, esDeEstaPc, esDeLaRedLocal };
