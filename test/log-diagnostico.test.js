"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { LogDiagnostico } = require("../print-core/log-diagnostico");

const carpetaTemporal = () => fs.mkdtempSync(path.join(os.tmpdir(), "log-diag-"));
const cerrarYEsperar = (log) => new Promise((ok) => (log.flujo ? (log.flujo.once("finish", ok), log.cerrar()) : ok()));

test("escribe una línea JSON por evento en el archivo del día", async () => {
  const carpeta = carpetaTemporal();
  const log = new LogDiagnostico(carpeta, { ahora: () => new Date("2026-12-09T18:00:00Z") });
  log.escribir("envio", { host: "10.0.0.1", ms: 12 });
  log.escribir("barrido", { ms: 900 });
  await cerrarYEsperar(log);
  const lineas = fs.readFileSync(path.join(carpeta, "diagnostico-2026-12-09.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(lineas.map((l) => l.tipo), ["envio", "barrido"]);
  assert.equal(lineas[0].host, "10.0.0.1");
  assert.equal(lineas[0].ts, "2026-12-09T18:00:00.000Z");
});

test("borra los archivos de más de 7 días y deja los demás", async () => {
  const carpeta = carpetaTemporal();
  for (const dia of ["2026-11-30", "2026-12-02", "2026-12-08"]) fs.writeFileSync(path.join(carpeta, `diagnostico-${dia}.log`), "x\n");
  fs.writeFileSync(path.join(carpeta, "otro.txt"), "x");
  const log = new LogDiagnostico(carpeta, { ahora: () => new Date("2026-12-09T18:00:00Z") });
  log.escribir("inicio");
  await cerrarYEsperar(log);
  assert.deepEqual(fs.readdirSync(carpeta).sort(), ["diagnostico-2026-12-02.log", "diagnostico-2026-12-08.log", "diagnostico-2026-12-09.log", "otro.txt"]);
});

test("al llegar al tope del día deja constancia y no escribe más", async () => {
  const carpeta = carpetaTemporal();
  const log = new LogDiagnostico(carpeta, { maximoBytesPorDia: 200, ahora: () => new Date("2026-12-09T18:00:00Z") });
  for (let i = 0; i < 50; i++) log.escribir("envio", { i });
  await cerrarYEsperar(log);
  const texto = fs.readFileSync(path.join(carpeta, "diagnostico-2026-12-09.log"), "utf8");
  assert.ok(texto.length < 400);
  assert.equal(texto.trim().split("\n").pop().includes("log_lleno"), true);
});

test("si la carpeta no se puede crear no lanza", () => {
  const archivoComoCarpeta = path.join(carpetaTemporal(), "archivo");
  fs.writeFileSync(archivoComoCarpeta, "x");
  const log = new LogDiagnostico(path.join(archivoComoCarpeta, "logs"));
  assert.doesNotThrow(() => log.escribir("envio"));
  assert.doesNotThrow(() => log.escribir("envio"));
});
