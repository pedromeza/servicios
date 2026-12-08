"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "./auth";
import { decrypt, encrypt } from "./crypto";
import { sendEmail } from "./email";
import { splitEmails } from "./emails";
import { productsText } from "./products";
import { whatsappNumber } from "./reminders";
import { LOCAL_PART_RE, suggestLocalPart } from "./mailbox-names";
import { MAILBOX_KEEP_DAYS, syncMailboxes } from "./mailbox-sync";
import { createAdminClient } from "./supabase/server";
import { addMailbox, generatePassword, mailboxExists, mailcowConfig, MailcowError, removeMailbox, setMailboxPassword } from "./mailcow";

export type MailboxRow = {
  id: string;
  address: string;
  created_at: string;
  has_password: boolean;
  disabled_at: string | null; // desactivado desde entonces (la suscripción dejó de estar activa)
  purge_on: string | null; // día en que se borrará si la suscripción no se reactiva
};

export type MailboxList =
  | {
      ok: true;
      ready: boolean; // el servidor de correo está conectado
      missing: string[]; // variables de entorno que faltan
      canManage: boolean; // solo el dueño crea, ve contraseñas y borra
      domain: string;
      webmail: string;
      client_name: string | null;
      programs: string; // programas de la suscripción ("AutoCAD", "Colección completa de Autodesk"…), para el mensaje al cliente
      renews_at: string | null; // vencimiento de la suscripción (YYYY-MM-DD), para el mensaje al cliente
      sub_active: boolean; // la suscripción está activa; si no, sus correos quedan desactivados
      keep_days: number; // días que se conserva un correo desactivado antes de borrarse
      phone: string | null; // WhatsApp del cliente (de su contacto), para mandarle los accesos
      client_emails: string[]; // correos del cliente, por si también se le mandan por correo
      suggestion: string; // usuario propuesto con el nombre del cliente (ya con distintivo si hace falta)
      items: MailboxRow[];
      client_others: string[]; // otros correos del mismo cliente (en otras suscripciones)
    }
  | { ok: false; error: string };

export type MailboxResult = { ok: true; id: string; address: string; password: string; webmail: string } | { ok: false; error: string };

const OWNER_ONLY = "Solo el dueño de la cuenta puede crear o cambiar correos.";
const MIGRATION = "Faltan migraciones de correos (0022 / 0023). Usa el aviso amarillo de arriba de la página.";
const passwordSchema = z.string().min(8, "La contraseña debe tener al menos 8 caracteres.").max(100, "Contraseña demasiado larga.");

const message = (err: unknown) => (err instanceof Error ? err.message : "Error inesperado.");
const dbMessage = (m: string) => (/mailboxes|disabled_at|schema cache|does not exist/i.test(m) ? MIGRATION : m);

type Db = Awaited<ReturnType<typeof requireUser>>["supabase"];

async function log(supabase: Db, action: string, id: string | null, detail: string) {
  try {
    const { user } = await requireUser();
    const { error } = await supabase.from("audit_log").insert({ action, entity: "mailbox", entity_id: id, detail: detail.slice(0, 200), actor_email: user.email ?? null });
    if (error) await supabase.from("audit_log").insert({ action, entity: "mailbox", entity_id: id });
  } catch {}
}

async function subscriptionClient(supabase: Db, subscriptionId: string) {
  const { data, error } = await supabase.from("subscriptions").select("id, client_id, status, deleted_at, renews_at, email_enc, plan, products, account:accounts(provider), client:clients(id,name,contact_enc)").eq("id", subscriptionId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("No se encontró la suscripción.");
  const client = (Array.isArray(data.client) ? data.client[0] : data.client) as { id: string; name: string; contact_enc: string | null } | null;
  const contact = client ? decrypt(client.contact_enc) : null;
  const contactEmails = contact?.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  return {
    client_id: (data.client_id as string | null) ?? null,
    client_name: client?.name ?? null,
    programs: productsText(data.plan, (data.products as string[] | null) ?? [], ((Array.isArray(data.account) ? data.account[0] : data.account) as { provider: string } | null)?.provider ?? ""),
    renews_at: (data.renews_at as string | null) ?? null,
    sub_active: data.status === "active" && !data.deleted_at,
    phone: whatsappNumber(contact),
    client_emails: [...new Set([...splitEmails(decrypt(data.email_enc as string | null)), ...contactEmails.map((e) => e.toLowerCase())])],
  };
}

/** Correos generados para una suscripción, más el usuario sugerido para el siguiente. */
export async function listMailboxes(subscriptionId: string): Promise<MailboxList> {
  if (!z.uuid().safeParse(subscriptionId).success) return { ok: false, error: "Identificador inválido." };
  const { supabase, isOwner } = await requireUser();
  const cfg = mailcowConfig();
  try {
    const { client_id, client_name, programs, renews_at, sub_active, phone, client_emails } = await subscriptionClient(supabase, subscriptionId);
    const { data, error } = await supabase.from("mailboxes").select("id, address, created_at, password_enc, subscription_id, client_id, disabled_at").order("created_at", { ascending: true });
    if (error) return { ok: false, error: dbMessage(error.message) };
    const rows = data ?? [];
    return {
      ok: true,
      ready: cfg.ready,
      missing: cfg.missing,
      canManage: isOwner,
      domain: cfg.domain,
      webmail: cfg.webmail,
      client_name,
      programs,
      renews_at,
      sub_active,
      keep_days: MAILBOX_KEEP_DAYS,
      phone,
      client_emails,
      suggestion: suggestLocalPart(client_name, rows.map((r) => r.address as string)),
      items: rows
        .filter((r) => r.subscription_id === subscriptionId)
        .map((r) => ({
          id: r.id as string,
          address: r.address as string,
          created_at: r.created_at as string,
          has_password: Boolean(r.password_enc),
          disabled_at: (r.disabled_at as string | null) ?? null,
          purge_on: r.disabled_at ? new Date(new Date(r.disabled_at as string).getTime() + MAILBOX_KEEP_DAYS * 86_400_000).toISOString() : null,
        })),
      client_others: client_id ? rows.filter((r) => r.client_id === client_id && r.subscription_id !== subscriptionId).map((r) => r.address as string) : [],
    };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

/**
 * Crea el buzón en mailcow y guarda sus accesos cifrados.
 * - Sin `local_part`: se arma con el nombre del cliente y, si ya está ocupado, se le agrega un distintivo (2, 3…).
 * - Sin `password`: se genera una aleatoria.
 */
export async function createMailbox(input: { subscription_id: string; local_part?: string; password?: string }): Promise<MailboxResult> {
  if (!z.uuid().safeParse(input.subscription_id).success) return { ok: false, error: "Identificador inválido." };
  const { supabase, isOwner } = await requireUser();
  if (!isOwner) return { ok: false, error: OWNER_ONLY };
  const cfg = mailcowConfig();
  if (!cfg.ready) return { ok: false, error: `El correo no está conectado: falta ${cfg.missing.join(", ")} en las variables de entorno.` };

  const manual = (input.local_part ?? "").trim().toLowerCase().replace(new RegExp(`@${cfg.domain.replace(/\./g, "\\.")}$`), "");
  if (manual && !LOCAL_PART_RE.test(manual)) return { ok: false, error: "Usuario inválido: usa solo letras, números, punto o guion, sin espacios ni @." };
  let password = (input.password ?? "").trim();
  if (password) {
    const p = passwordSchema.safeParse(password);
    if (!p.success) return { ok: false, error: p.error.issues[0].message };
  } else password = generatePassword();

  try {
    const { client_id, client_name } = await subscriptionClient(supabase, input.subscription_id);
    const taken = await supabase.from("mailboxes").select("address");
    if (taken.error) return { ok: false, error: dbMessage(taken.error.message) };
    const used = new Set((taken.data ?? []).map((r) => (r.address as string).toLowerCase()));

    let local = manual;
    if (manual) {
      if (used.has(`${manual}@${cfg.domain}`) || (await mailboxExists(`${manual}@${cfg.domain}`))) return { ok: false, error: `${manual}@${cfg.domain} ya existe. Prueba con otro usuario.` };
    } else {
      // Automático: busca el primer usuario libre aquí y en el servidor.
      for (let tries = 0; ; tries++) {
        local = suggestLocalPart(client_name, used);
        if (!(await mailboxExists(`${local}@${cfg.domain}`))) break;
        used.add(`${local}@${cfg.domain}`);
        if (tries >= 20) return { ok: false, error: "No se encontró un usuario libre. Escríbelo a mano." };
      }
    }

    const address = await addMailbox({ local_part: local, name: client_name ?? local, password });
    const saved = await supabase
      .from("mailboxes")
      .insert({ subscription_id: input.subscription_id, client_id, address, password_enc: encrypt(password) })
      .select("id")
      .single();
    if (saved.error) {
      // Que no quede un buzón en el servidor que la app no conoce.
      await removeMailbox(address).catch(() => undefined);
      return { ok: false, error: dbMessage(saved.error.message) };
    }
    await log(supabase, "create", saved.data.id as string, address);
    // Si la suscripción no está activa, el correo nace desactivado (misma regla que los demás).
    await syncMailboxes(createAdminClient(), { subscriptionId: input.subscription_id }).catch(() => undefined);
    revalidatePath("/", "layout");
    return { ok: true, id: saved.data.id as string, address, password, webmail: cfg.webmail };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

/** Cambia la contraseña del buzón (aleatoria si no se escribe una) en el servidor y en la app. */
export async function resetMailboxPassword(id: string, newPassword?: string): Promise<MailboxResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Identificador inválido." };
  const { supabase, isOwner } = await requireUser();
  if (!isOwner) return { ok: false, error: OWNER_ONLY };
  let password = (newPassword ?? "").trim();
  if (password) {
    const p = passwordSchema.safeParse(password);
    if (!p.success) return { ok: false, error: p.error.issues[0].message };
  } else password = generatePassword();
  try {
    const { data, error } = await supabase.from("mailboxes").select("id, address").eq("id", id).maybeSingle();
    if (error) return { ok: false, error: dbMessage(error.message) };
    if (!data) return { ok: false, error: "No se encontró el correo." };
    await setMailboxPassword(data.address as string, password);
    const upd = await supabase.from("mailboxes").update({ password_enc: encrypt(password) }).eq("id", id);
    if (upd.error) return { ok: false, error: `La contraseña cambió en el servidor pero no se pudo guardar aquí: ${upd.error.message}. Vuelve a generarla.` };
    await log(supabase, "update", id, `${data.address} · nueva contraseña`);
    return { ok: true, id, address: data.address as string, password, webmail: mailcowConfig().webmail };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

/** Borra el buzón del servidor (con todos sus mensajes) y de la app. No se puede deshacer. */
export async function deleteMailbox(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Identificador inválido." };
  const { supabase, isOwner } = await requireUser();
  if (!isOwner) return { ok: false, error: OWNER_ONLY };
  try {
    const { data, error } = await supabase.from("mailboxes").select("id, address").eq("id", id).maybeSingle();
    if (error) return { ok: false, error: dbMessage(error.message) };
    if (!data) return { ok: false, error: "No se encontró el correo." };
    try {
      await removeMailbox(data.address as string);
    } catch (err) {
      // Si ya no existe en el servidor, solo falta quitarlo de aquí.
      if (!(err instanceof MailcowError) || (await mailboxExists(data.address as string))) throw err;
    }
    const del = await supabase.from("mailboxes").delete().eq("id", id);
    if (del.error) return { ok: false, error: del.error.message };
    await log(supabase, "purge", id, data.address as string);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

/** Opcional: manda al cliente, por correo, el mismo mensaje de accesos que se arma para WhatsApp. */
export async function emailMailboxAccess(id: string, to: string, text: string): Promise<{ ok: boolean; error?: string }> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Identificador inválido." };
  const dest = z.email("Correo de destino inválido.").safeParse(to.trim().toLowerCase());
  if (!dest.success) return { ok: false, error: dest.error.issues[0].message };
  const body = text.trim();
  if (!body || body.length > 2000) return { ok: false, error: "El mensaje está vacío o es demasiado largo." };
  const { supabase, isOwner } = await requireUser();
  if (!isOwner) return { ok: false, error: OWNER_ONLY };
  const { data, error } = await supabase.from("mailboxes").select("id, address").eq("id", id).maybeSingle();
  if (error) return { ok: false, error: dbMessage(error.message) };
  if (!data) return { ok: false, error: "No se encontró el correo." };
  const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#0f172a;white-space:pre-wrap">${esc(body)}</div>`;
  const res = await sendEmail(dest.data, "Accesos de tu correo · PGPM MEX", html, body);
  if (!res.ok) return { ok: false, error: res.error };
  await log(supabase, "remind", id, `${data.address} → ${dest.data}`);
  return { ok: true };
}
