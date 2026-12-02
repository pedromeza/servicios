"use client";

import { Check, Copy, KeyRound, Loader2, Mail, Trash2 } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { createMailbox, deleteMailbox, listMailboxes, resetMailboxPassword, type MailboxList, type MailboxResult } from "@/lib/mailbox-actions";
import { fmtDate } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Field, Input } from "@/components/ui/Fields";
import { SecretField } from "@/components/ui/SecretField";

type Loaded = Extract<MailboxList, { ok: true }>;
type Created = Extract<MailboxResult, { ok: true }>;

/** Correos PGPM de una suscripción: los que ya tiene y el formulario para generar otro en el servidor de correo. */
export function MailboxDialog({
  subscriptionId,
  clientName,
  initialError,
  onClose,
}: {
  subscriptionId: string;
  clientName: string | null;
  /** Error al generar el correo desde el formulario de nueva suscripción. */
  initialError?: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [local, setLocal] = useState("");
  const [password, setPassword] = useState("");
  const [fresh, setFresh] = useState<Created | null>(null);
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; address: string } | null>(null);
  const [pending, start] = useTransition();

  const load = async (keepLocal = false) => {
    const res = await listMailboxes(subscriptionId);
    if (!res.ok) return setLoadError(res.error);
    setLoadError(null);
    setData(res);
    if (!keepLocal) setLocal(res.suggestion);
  };
  useEffect(() => {
    let alive = true;
    listMailboxes(subscriptionId).then((res) => {
      if (!alive) return;
      if (!res.ok) return setLoadError(res.error);
      setData(res);
      setLocal(res.suggestion);
    });
    return () => {
      alive = false;
    };
  }, [subscriptionId]);

  const accessText = (c: Created) => [`Correo: ${c.address}`, `Contraseña: ${c.password}`, c.webmail ? `Entrar: ${c.webmail}` : ""].filter(Boolean).join("\n");
  const copyAccess = async (c: Created) => {
    try {
      await navigator.clipboard.writeText(accessText(c));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("No se pudo copiar al portapapeles.");
    }
  };

  const generate = () =>
    start(async () => {
      setError(null);
      const res = await createMailbox({ subscription_id: subscriptionId, local_part: local, password });
      if (!res.ok) return setError(res.error);
      setFresh(res);
      setPassword("");
      await load();
    });

  const newPassword = (id: string) =>
    start(async () => {
      setError(null);
      const res = await resetMailboxPassword(id);
      if (!res.ok) return setError(res.error);
      setFresh(res);
    });

  return (
    <>
      <Dialog open onClose={onClose} title="Correos PGPM" description={clientName ? `Accesos de correo de ${clientName}` : "Accesos de correo de esta suscripción"}>
        <div className="space-y-4">
          {loadError && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}
          {!data && !loadError && (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 size={15} className="animate-spin" /> Cargando…
            </p>
          )}

          {data && !data.ready && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="font-semibold">El servidor de correo aún no está conectado.</p>
              <p className="mt-1">
                Falta en Vercel → Settings → Environment Variables: <code className="font-mono text-xs">{data.missing.join(", ")}</code>. Después vuelve a desplegar.
              </p>
            </div>
          )}

          {fresh && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-900">
              <p className="mb-2 font-semibold">Accesos listos. Cópialos para enviárselos al cliente.</p>
              <pre className="whitespace-pre-wrap break-all rounded-md bg-white/70 px-3 py-2 font-mono text-xs text-navy-900">{accessText(fresh)}</pre>
              <Button size="sm" variant="secondary" className="mt-2" onClick={() => copyAccess(fresh)}>
                {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />} {copied ? "Copiado" : "Copiar accesos"}
              </Button>
            </div>
          )}

          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          {data && data.items.length > 0 && (
            <ul className="divide-y divide-navy-100 rounded-lg border border-navy-100">
              {data.items.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 break-all text-sm font-medium text-navy-900">
                      <Mail size={14} className="shrink-0 text-brand" /> {m.address}
                    </div>
                    <div className="text-xs text-slate-400">creado {fmtDate(m.created_at.slice(0, 10))}</div>
                  </div>
                  {data.canManage && (
                    <div className="flex items-center gap-1">
                      {m.has_password && <SecretField key={fresh?.id === m.id ? fresh.password : m.id} entity="mailbox_password" id={m.id} />}
                      <Button size="icon" variant="ghost" aria-label="Generar contraseña nueva" title="Generar contraseña nueva" disabled={pending || !data.ready} onClick={() => newPassword(m.id)}>
                        <KeyRound size={15} />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Eliminar correo" title="Eliminar correo" className="hover:text-red-600" disabled={pending || !data.ready} onClick={() => setRemoving(m)}>
                        <Trash2 size={15} />
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {data && data.items.length === 0 && data.ready && <p className="text-sm text-slate-500">Esta suscripción todavía no tiene correo PGPM.</p>}

          {data && data.client_others.length > 0 && (
            <p className="text-xs text-slate-500">
              Este cliente ya tiene {data.client_others.length === 1 ? "otro correo" : "otros correos"} en otra suscripción: <span className="font-medium text-slate-700">{data.client_others.join(", ")}</span>. El nuevo lleva un distintivo para no confundirlos.
            </p>
          )}

          {data && data.ready && data.canManage && (
            <div className="space-y-3 border-t border-navy-100 pt-4">
              <Field label={data.items.length ? "Generar otro correo" : "Generar correo"} hint="Se propone con el nombre del cliente; puedes escribir otro.">
                <div className="flex items-center gap-2">
                  <Input value={local} onChange={(ev) => setLocal(ev.target.value.toLowerCase().replace(/\s+/g, ""))} placeholder="usuario" autoComplete="off" spellCheck={false} />
                  <span className="shrink-0 text-sm text-slate-500">@{data.domain}</span>
                </div>
              </Field>
              <Field label="Contraseña" hint="Déjala vacía para generar una segura automáticamente. Se guarda cifrada.">
                <Input value={password} onChange={(ev) => setPassword(ev.target.value)} placeholder="Automática" autoComplete="off" spellCheck={false} />
              </Field>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={onClose}>
                  Cerrar
                </Button>
                <Button disabled={pending || !local} onClick={generate}>
                  {pending ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />} {pending ? "Generando…" : "Generar correo"}
                </Button>
              </div>
            </div>
          )}
          {data && data.ready && !data.canManage && <p className="text-xs text-slate-500">Solo el dueño de la cuenta puede generar correos y ver sus contraseñas.</p>}
        </div>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        pending={pending}
        title="Eliminar correo"
        confirmLabel="Borrar correo"
        description={`Se borrará ${removing?.address ?? ""} del servidor de correo junto con todos sus mensajes. Esta acción no se puede deshacer.`}
        onConfirm={() => {
          if (!removing) return;
          start(async () => {
            const res = await deleteMailbox(removing.id);
            if (!res.ok) setError(res.error ?? "No se pudo borrar.");
            else if (fresh?.id === removing.id) setFresh(null);
            setRemoving(null);
            await load(true);
          });
        }}
      />
    </>
  );
}
