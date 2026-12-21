import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { ESTILOS_INTEGRADOS } from "./estilos.js";

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS estilos (
  id INTEGER PRIMARY KEY,
  nombre TEXT UNIQUE NOT NULL,
  intro TEXT NOT NULL,
  regla_estilo TEXT NOT NULL,
  tipografia TEXT NOT NULL,
  integrado INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS proyectos (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  nombre TEXT NOT NULL,
  estilo_id INTEGER REFERENCES estilos(id),
  carcasa TEXT NOT NULL,
  logo TEXT,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS recursos (
  id INTEGER PRIMARY KEY,
  proyecto_id INTEGER NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('personaje','escenario','artefacto')),
  nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  imagen TEXT,
  estado TEXT NOT NULL DEFAULT 'listo',
  error TEXT,
  orden INTEGER NOT NULL DEFAULT 0,
  archivado INTEGER NOT NULL DEFAULT 0,
  UNIQUE (proyecto_id, tipo, nombre)
);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY,
  proyecto_id INTEGER NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  fecha TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  escenario_id INTEGER REFERENCES recursos(id) ON DELETE SET NULL,
  hora_del_dia TEXT,
  descripcion_escena TEXT NOT NULL DEFAULT '',
  texto_y_objetos TEXT NOT NULL DEFAULT '',
  texto_exacto TEXT NOT NULL DEFAULT '',
  generacion_id INTEGER,
  UNIQUE (proyecto_id, slug)
);
CREATE TABLE IF NOT EXISTS post_recursos (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  recurso_id INTEGER NOT NULL REFERENCES recursos(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, recurso_id)
);
CREATE TABLE IF NOT EXISTS generaciones (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL DEFAULT '',
  imagen TEXT,
  final TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente',
  error TEXT,
  creada TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS usos (
  id INTEGER PRIMARY KEY,
  proyecto_id INTEGER,
  tipo TEXT NOT NULL,
  creado TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ajustes (clave TEXT PRIMARY KEY, valor TEXT);
`;

export function abrirDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "instamaker.db"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  db.exec(ESQUEMA);
  // Bases creadas antes de existir el nombre para mostrar.
  if (!db.prepare("PRAGMA table_info(recursos)").all().some((c) => c.name === "nombre_visible"))
    db.exec("ALTER TABLE recursos ADD COLUMN nombre_visible TEXT");
  const ins = db.prepare(
    "INSERT OR IGNORE INTO estilos (nombre, intro, regla_estilo, tipografia, integrado) VALUES (?,?,?,?,1)",
  );
  for (const e of ESTILOS_INTEGRADOS) ins.run(e.nombre, e.intro, e.regla_estilo, e.tipografia);
  db.prepare("UPDATE generaciones SET estado='error', error='Interrumpida al cerrar la aplicación.' WHERE estado IN ('pendiente','generando')").run();
  db.prepare("UPDATE recursos SET estado='error', error='Interrumpida al cerrar la aplicación.' WHERE estado='generando'").run();
  return db;
}

export function transaccion(db, fn) {
  db.exec("BEGIN");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function ajuste(db, clave, def = null) {
  const f = db.prepare("SELECT valor FROM ajustes WHERE clave=?").get(clave);
  return f ? f.valor : def;
}
export function guardarAjuste(db, clave, valor) {
  db.prepare("INSERT INTO ajustes (clave, valor) VALUES (?,?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor").run(clave, String(valor));
}
