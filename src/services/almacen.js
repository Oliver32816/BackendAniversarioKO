import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const TIPOS = { fotos: /\.(jpe?g|png|webp|avif)$/i, pdf: /\.pdf$/i, audios: /\.(mp3|m4a|ogg)$/i, musica: /\.(mp3|m4a|ogg)$/i };
const texto = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);

export function crearAlmacen(carpeta) {
  /** Nombres de los archivos permitidos. Ignora carpetas, enlaces y archivos ocultos. */
  async function listar(tipo) {
    if (!Object.hasOwn(TIPOS, tipo)) return null;
    const hijos = await readdir(join(carpeta, tipo), { withFileTypes: true }).catch(() => []);
    return hijos.filter((h) => h.isFile() && !h.name.startsWith('.') && TIPOS[tipo].test(h.name)).map((h) => h.name)
      .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  }
  /** Basta copiar una imagen a la carpeta; fotos.json solo agrega título y descripción. */
  async function fotos() {
    let notas = {};
    try { notas = JSON.parse(await readFile(join(carpeta, 'fotos', 'fotos.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') console.warn('fotos.json no se pudo leer:', e.message); }
    return (await listar('fotos')).map((archivo) => {
      const n = Object.hasOwn(notas, archivo) ? notas[archivo] : {};
      return { url: `/api/archivos/fotos/${encodeURIComponent(archivo)}`, titulo: texto(n.titulo, 60) ?? 'Nuevo recuerdo', descripcion: texto(n.descripcion, 120) ?? '', alt: texto(n.alt, 200) ?? 'Foto de Karlita y Oliver', foco: texto(n.foco, 20) ?? '50% 50%', ancha: n.ancha === true };
    });
  }
  /** Poemas y cartas. Viven aquí, y no en el frontend, para que solo los lea quien abrió el cofre. */
  async function leerTexto(nombre) {
    try { return JSON.parse(await readFile(join(carpeta, 'textos', `${nombre}.json`), 'utf8')); } catch (e) { console.error(`textos/${nombre}.json no se pudo leer:`, e.message); return null; }
  }
  const textos = async () => ({ historia: await leerTexto('historia'), carta: await leerTexto('carta') });

  return { listar, fotos, textos, carpeta };
}
