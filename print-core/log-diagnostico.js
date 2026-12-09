"use strict";
// Log de diagnóstico en disco: una línea JSON por evento, un archivo por día, en
// %ProgramData%\Yalo\PrintAgent\logs\diagnostico-AAAA-MM-DD.log. Es para soporte: qué pidió cada equipo,
// cuánto tardó cada impresora, qué barridos de red hubo. Nunca lanza: un log que falla no puede frenar la impresión.

const fs = require("fs");
const path = require("path");

const DIAS_CONSERVADOS = 7;
/** Tope por día: si un loop de errores lo llena, se corta (y se deja constancia) en vez de comerse el disco. */
const MAXIMO_BYTES_POR_DIA = 25 * 1024 * 1024;
const NOMBRE_ARCHIVO = /^diagnostico-(\d{4}-\d{2}-\d{2})\.log$/;

/** Día en hora local de la PC (la del operador), AAAA-MM-DD. */
const diaLocal = (fecha) => new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

class LogDiagnostico {
  /**
   * @param {string} carpeta
   * @param {{ diasConservados?: number, maximoBytesPorDia?: number, ahora?: () => Date }} [opciones]
   */
  constructor(carpeta, { diasConservados = DIAS_CONSERVADOS, maximoBytesPorDia = MAXIMO_BYTES_POR_DIA, ahora = () => new Date() } = {}) {
    this.carpeta = carpeta;
    this.diasConservados = diasConservados;
    this.maximoBytesPorDia = maximoBytesPorDia;
    this.ahora = ahora;
    this.dia = null;
    this.flujo = null;
    this.bytes = 0;
    this.lleno = false;
    this.fallo = false;
  }

  /** @param {string} tipo @param {object} [datos] */
  escribir(tipo, datos = {}) {
    try {
      const ahora = this.ahora();
      this.prepararDia(diaLocal(ahora));
      if (!this.flujo || this.lleno) return;
      const linea = `${JSON.stringify({ ts: ahora.toISOString(), tipo, ...datos })}\n`;
      if (this.bytes + linea.length > this.maximoBytesPorDia) {
        this.lleno = true;
        this.flujo.write(`${JSON.stringify({ ts: ahora.toISOString(), tipo: "log_lleno", maximoBytes: this.maximoBytesPorDia })}\n`);
        return;
      }
      this.bytes += linea.length;
      this.flujo.write(linea);
    } catch (error) {
      this.avisarFallo(error);
    }
  }

  prepararDia(dia) {
    if (dia === this.dia) return;
    this.cerrar();
    this.dia = dia;
    this.lleno = false;
    if (this.fallo) return;
    fs.mkdirSync(this.carpeta, { recursive: true });
    this.purgar(dia);
    const archivo = path.join(this.carpeta, `diagnostico-${dia}.log`);
    this.bytes = fs.existsSync(archivo) ? fs.statSync(archivo).size : 0;
    this.flujo = fs.createWriteStream(archivo, { flags: "a" });
    this.flujo.on("error", (error) => this.avisarFallo(error));
  }

  /** Borra los archivos de más de `diasConservados` días (por el nombre, no por la fecha de modificación). */
  purgar(dia) {
    const limite = new Date(`${dia}T00:00:00Z`).getTime() - this.diasConservados * 86400000;
    for (const nombre of fs.readdirSync(this.carpeta)) {
      const coincide = NOMBRE_ARCHIVO.exec(nombre);
      if (coincide && new Date(`${coincide[1]}T00:00:00Z`).getTime() < limite) fs.unlinkSync(path.join(this.carpeta, nombre));
    }
  }

  avisarFallo(error) {
    if (this.fallo) return;
    this.fallo = true;
    this.flujo = null;
    console.error(new Date().toISOString(), "El log de diagnóstico dejó de escribir", error.message);
  }

  cerrar() {
    if (this.flujo) this.flujo.end();
    this.flujo = null;
  }
}

module.exports = { LogDiagnostico, DIAS_CONSERVADOS, MAXIMO_BYTES_POR_DIA };
