import { normalizeName } from "./names";

/** Parte local válida: letras, números, punto, guion y guion bajo; empieza y termina en letra o número. */
export const LOCAL_PART_RE = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;

/** "Edgar Nayar Pérez" → "edgar.nayar": las dos primeras palabras del nombre, sin acentos ni símbolos. */
export function localPartFor(name: string | null | undefined): string {
  const words = normalizeName(name ?? "")
    .replace(/[^a-z0-9 ]/g, "")
    .split(" ")
    .filter(Boolean);
  return words.slice(0, 2).join(".").slice(0, 40) || "cliente";
}

/**
 * Propone un usuario libre. Si el cliente ya tiene un correo (o el nombre está ocupado),
 * agrega un distintivo: edgar.nayar, edgar.nayar2, edgar.nayar3…
 */
export function suggestLocalPart(name: string | null | undefined, taken: Iterable<string>, start = 1): string {
  const used = new Set([...taken].map((t) => t.toLowerCase().split("@")[0]));
  const base = localPartFor(name);
  for (let n = Math.max(1, start); n < 1000; n++) {
    const candidate = n === 1 ? base : `${base}${n}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}${Date.now()}`;
}
