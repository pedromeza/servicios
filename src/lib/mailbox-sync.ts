import "server-only";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { mailcowConfigured, removeMailbox, setMailboxActive } from "./mailcow";
import type { createAdminClient } from "./supabase/server";

/** Días que un buzón desactivado se conserva antes de borrarse con todos sus mensajes. */
export const MAILBOX_KEEP_DAYS = 60;

type Db = ReturnType<typeof createAdminClient>;
export type MailboxSync = { disabled: string[]; enabled: string[]; purged: string[]; failures: string[] };

/**
 * Depuración de correos PGPM:
 * - Suscripción activa (y fuera de la papelera) → buzón activo.
 * - Vencida, no renovada, cancelada, en la papelera o ya sin suscripción → buzón desactivado: el cliente no entra, pero no se pierde nada.
 * - Con `purge`: los que llevan más de 60 días desactivados se borran del servidor y de la app.
 * Usa el cliente de servicio porque también corre desde el cron y cuando un ayudante cambia un estado.
 */
export async function syncMailboxes(db: Db, opts: { subscriptionId?: string; purge?: boolean } = {}): Promise<MailboxSync> {
  const out: MailboxSync = { disabled: [], enabled: [], purged: [], failures: [] };
  if (!mailcowConfigured()) return out;
  let query = db.from("mailboxes").select("id,user_id,address,disabled_at,subscription_id,subscription:subscriptions(status,deleted_at)");
  if (opts.subscriptionId) query = query.eq("subscription_id", opts.subscriptionId);
  const { data, error } = await query;
  if (error) return out; // migraciones 0022/0023 pendientes: no hay nada que depurar todavía

  const limit = Date.now() - MAILBOX_KEEP_DAYS * 86_400_000;
  for (const m of (data ?? []) as any[]) {
    const sub = Array.isArray(m.subscription) ? m.subscription[0] : m.subscription;
    const shouldBeActive = Boolean(sub) && !sub.deleted_at && sub.status === "active";
    try {
      if (shouldBeActive && m.disabled_at) {
        await setMailboxActive(m.address, true);
        await db.from("mailboxes").update({ disabled_at: null }).eq("id", m.id);
        out.enabled.push(m.address);
      } else if (!shouldBeActive && !m.disabled_at) {
        await setMailboxActive(m.address, false);
        await db.from("mailboxes").update({ disabled_at: new Date().toISOString() }).eq("id", m.id);
        out.disabled.push(m.address);
      } else if (!shouldBeActive && opts.purge && new Date(m.disabled_at).getTime() < limit) {
        await removeMailbox(m.address);
        await db.from("mailboxes").delete().eq("id", m.id);
        await db.from("audit_log").insert({ user_id: m.user_id, action: "purge", entity: "mailbox", entity_id: m.id, detail: `${m.address} · ${MAILBOX_KEEP_DAYS} días desactivado` });
        out.purged.push(m.address);
      }
    } catch (err) {
      out.failures.push(`${m.address}: ${err instanceof Error ? err.message : "error"}`);
    }
  }
  return out;
}

/** Borra del servidor y de la app todos los buzones de una suscripción (al eliminarla definitivamente). */
export async function removeMailboxesOf(db: Db, subscriptionId: string): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await db.from("mailboxes").select("id,address").eq("subscription_id", subscriptionId);
  if (error || !data?.length) return { ok: true };
  if (!mailcowConfigured()) return { ok: false, error: "Esta suscripción tiene correos PGPM y el servidor de correo no está conectado. Bórralos primero o revisa las variables MAILCOW_*." };
  for (const m of data as any[]) {
    try {
      await removeMailbox(m.address);
    } catch (err) {
      return { ok: false, error: `No se pudo borrar el correo ${m.address}: ${err instanceof Error ? err.message : "error"}` };
    }
    await db.from("mailboxes").delete().eq("id", m.id);
  }
  return { ok: true };
}
