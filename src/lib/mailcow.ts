import "server-only";
import { randomInt } from "node:crypto";

/**
 * Cliente de la API de mailcow (servidor de correo de PGPM).
 * Variables: MAILCOW_URL (https://mail.tudominio), MAILCOW_API_KEY (llave de lectura y escritura),
 * MAILCOW_DOMAIN (dominio de los buzones) y, opcional, MAILCOW_QUOTA_MB (cuota por buzón, 1024 por defecto).
 */
export function mailcowConfig() {
  const url = (process.env.MAILCOW_URL ?? "").trim().replace(/\/+$/, "");
  const key = (process.env.MAILCOW_API_KEY ?? "").trim();
  const domain = (process.env.MAILCOW_DOMAIN ?? "").trim().toLowerCase();
  const quota = Math.max(0, Math.floor(Number(process.env.MAILCOW_QUOTA_MB) || 1024));
  const missing = [!url && "MAILCOW_URL", !key && "MAILCOW_API_KEY", !domain && "MAILCOW_DOMAIN"].filter(Boolean) as string[];
  return { url, key, domain, quota, missing, ready: missing.length === 0, webmail: url ? `${url}/SOGo` : "" };
}

export function mailcowConfigured(): boolean {
  return mailcowConfig().ready;
}

export class MailcowError extends Error {
  constructor(
    message: string,
    public code: string = "",
  ) {
    super(message);
  }
}

const MESSAGES: Record<string, string> = {
  object_exists: "Ese correo ya existe en el servidor.",
  mailbox_invalid: "El nombre del correo no es válido.",
  domain_invalid: "El dominio no existe en el servidor de correo.",
  password_complexity: "La contraseña no cumple la política del servidor de correo.",
  password_mismatch: "Las contraseñas no coinciden.",
  max_mailbox_exceeded: "El dominio ya llegó a su máximo de buzones.",
  mailbox_quota_exceeded: "La cuota pedida supera el máximo por buzón del dominio.",
  mailbox_quota_left_exceeded: "Al dominio no le queda espacio para otro buzón de ese tamaño.",
  access_denied: "El servidor de correo negó el acceso a la llave.",
  "authentication failed": "La llave de la API no es válida.",
};

type Item = { type?: string; msg?: unknown };

async function call<T>(path: string, body?: unknown): Promise<T> {
  const { url, key, missing } = mailcowConfig();
  if (missing.length) throw new MailcowError(`El correo no está conectado: falta ${missing.join(", ")}.`, "not_configured");
  let res: Response;
  try {
    res = await fetch(`${url}/api/v1/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "X-API-Key": key, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new MailcowError(`No se pudo conectar con el servidor de correo (${err instanceof Error ? err.message : "error de red"}).`, "network");
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new MailcowError(`El servidor de correo respondió algo inesperado (HTTP ${res.status}). Revisa MAILCOW_URL.`, "bad_response");
  }
  // Las escrituras responden una lista de resultados; los errores de acceso, un solo objeto.
  const items: Item[] = Array.isArray(json) ? (json as Item[]) : json && typeof json === "object" && "type" in json ? [json as Item] : [];
  const bad = items.find((i) => i.type && i.type !== "success");
  if (bad) {
    const parts = (Array.isArray(bad.msg) ? bad.msg : [bad.msg]).map((m) => String(m ?? ""));
    const code = parts[0] ?? "";
    const ipHint = /api access denied|not allowed|ip/i.test(parts.join(" ")) && res.status === 401 ? " Revisa las IP permitidas de la API en mailcow." : "";
    throw new MailcowError((MESSAGES[code] ?? `Servidor de correo: ${parts.filter(Boolean).join(" · ") || `HTTP ${res.status}`}`) + ipHint, code);
  }
  if (!res.ok) throw new MailcowError(`Servidor de correo: HTTP ${res.status}.`, String(res.status));
  // Una escritura sin ningún "success" no se hizo (p. ej. la llave no llegó): nunca se da por buena.
  if (body !== undefined && !items.some((i) => i.type === "success")) {
    throw new MailcowError("El servidor de correo no confirmó el cambio. Revisa MAILCOW_URL y MAILCOW_API_KEY.", "no_confirmation");
  }
  return json as T;
}

/** ¿Ya existe ese buzón en el servidor? */
export async function mailboxExists(address: string): Promise<boolean> {
  const data = await call<Record<string, unknown> | unknown[]>(`get/mailbox/${encodeURIComponent(address)}`);
  return Boolean(data) && !Array.isArray(data) && typeof (data as Record<string, unknown>).username === "string";
}

export async function addMailbox(input: { local_part: string; name: string; password: string }): Promise<string> {
  const { domain, quota } = mailcowConfig();
  await call("add/mailbox", {
    local_part: input.local_part,
    domain,
    name: input.name,
    quota: String(quota),
    password: input.password,
    password2: input.password,
    active: "1",
    force_pw_update: "0",
    tls_enforce_in: "0",
    tls_enforce_out: "0",
  });
  return `${input.local_part}@${domain}`;
}

export async function setMailboxPassword(address: string, password: string): Promise<void> {
  await call("edit/mailbox", { items: [address], attr: { password, password2: password } });
}

/** Activa o desactiva el buzón: desactivado no puede entrar ni recibir, pero conserva sus mensajes. */
export async function setMailboxActive(address: string, active: boolean): Promise<void> {
  await call("edit/mailbox", { items: [address], attr: { active: active ? "1" : "0" } });
}

export async function removeMailbox(address: string): Promise<void> {
  await call("delete/mailbox", [address]);
}

/** Contraseña aleatoria de 16 caracteres con mayúsculas, minúsculas, números y símbolo; sin caracteres que se confunden. */
export function generatePassword(length = 16): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "!#%*-_"];
  const all = sets.join("");
  const chars = sets.map((s) => s[randomInt(s.length)]);
  while (chars.length < length) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
