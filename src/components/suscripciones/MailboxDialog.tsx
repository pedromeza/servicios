"use client";

import { Check, Copy, KeyRound, Loader2, Mail, MessageCircle, Send, Trash2 } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { revealSecret } from "@/lib/actions";
import { createMailbox, deleteMailbox, emailMailboxAccess, listMailboxes, resetMailboxPassword, type MailboxList, type MailboxResult } from "@/lib/mailbox-actions";
import { whatsappLink } from "@/lib/reminders";
import { fmtDate } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Field, Input, Textarea } from "@/components/ui/Fields";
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
  // Mensaje listo para mandar al cliente (se puede editar antes de enviarlo).
  const [msg, setMsg] = useState("");
  const [isNew, setIsNew] = useState(false); // avisar que los accesos anteriores se dieron de baja
  const [byEmail, setByEmail] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [emailSent, setEmailSent] = useState<string | null>(null);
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

  const accessText = (c: Created, replaced = false) =>
    [
      replaced
        ? `Hola${clientName ? ` ${clientName.split(" ")[0]}` : ""}, te saludamos de PGPM MEX. Tus accesos anteriores se dieron de baja y tuvimos que generarte unos nuevos. Estos son tus nuevos accesos:`
        : `Hola${clientName ? ` ${clientName.split(" ")[0]}` : ""}, te saludamos de PGPM MEX. Estos son los accesos de tu correo:`,
      "",
      c.webmail ? `Entra aquí: ${c.webmail}` : "",
      `Correo: ${c.address}`,
      `Contraseña: ${c.password}`,
      "",
      `Tu acceso a ${!data?.programs ? "tu programa" : /^colecci[oó]n/i.test(data.programs) ? `la ${data.programs.charAt(0).toLowerCase()}${data.programs.slice(1)}` : data.programs} es con este mismo correo y contraseña.`,
      data?.renews_at ? `Tu licencia vence el ${fmtDate(data.renews_at)}.` : "",
      "",
      "Guárdalos en un lugar seguro.",
    ]
      .filter((l, i, a) => l !== "" || a[i - 1] !== "")
      .join("\n");
  /** Muestra los accesos y deja listo el mensaje para el cliente. */
  const show = (c: Created) => {
    setFresh(c);
    setMsg(accessText(c, isNew));
    setEmailSent(null);
  };
  const copyAccess = async () => {
    try {
      await navigator.clipboard.writeText(msg);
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
      show(res);
      setPassword("");
      await load();
    });

  const newPassword = (id: string) =>
    start(async () => {
      setError(null);
      const res = await resetMailboxPassword(id);
      if (!res.ok) return setError(res.error);
      show(res);
    });

  /** Accesos de un correo que ya existía: consulta su contraseña y arma el mensaje. */
  const share = (m: { id: string; address: string }) =>
    start(async () => {
      setError(null);
      const res = await revealSecret("mailbox_password", m.id);
      if (!res.ok) return setError(res.error);
      show({ ok: true, id: m.id, address: m.address, password: res.value, webmail: data?.webmail ?? "" });
    });

  const sendByEmail = () =>
    start(async () => {
      if (!fresh) return;
      setError(null);
      const to = emailTo || data?.client_emails[0] || "";
      const res = await emailMailboxAccess(fresh.id, to, msg);
      if (!res.ok) return setError(res.error ?? "No se pudo enviar.");
      setEmailSent(to);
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
              <p className="font-semibold break-all">{fresh.address}</p>
              <p className="mt-1">
                Contraseña: <code className="select-all rounded bg-white/80 px-1.5 py-0.5 font-mono text-sm font-semibold text-navy-900">{fresh.password}</code>
              </p>
              <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 accent-brand"
                  checked={isNew}
                  onChange={(ev) => {
                    setIsNew(ev.target.checked);
                    setMsg(accessText(fresh, ev.target.checked));
                  }}
                />
                <span>Son accesos nuevos: avisar que los anteriores se dieron de baja</span>
              </label>
              <p className="mb-1.5 mt-3 text-xs font-semibold uppercase tracking-wide text-emerald-800">Mensaje para el cliente</p>
              <Textarea value={msg} onChange={(ev) => setMsg(ev.target.value)} rows={7} className="bg-white font-mono text-xs" spellCheck={false} />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <a
                  href={data?.phone ? whatsappLink(data.phone, msg) : `https://wa.me/?text=${encodeURIComponent(msg)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={data?.phone ? "Mandar al WhatsApp del cliente" : "Abrir WhatsApp y elegir a quién mandarlo"}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-sm font-semibold text-white transition hover:brightness-95"
                >
                  <MessageCircle size={15} /> Mandar por WhatsApp
                </a>
                <Button size="sm" variant="secondary" onClick={copyAccess}>
                  {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />} {copied ? "Copiado" : "Copiar mensaje"}
                </Button>
                {!byEmail && (
                  <button type="button" onClick={() => setByEmail(true)} className="text-xs font-medium text-emerald-800 underline-offset-2 hover:underline">
                    También enviarlo por correo
                  </button>
                )}
              </div>
              {!data?.phone && <p className="mt-1.5 text-xs text-emerald-800/80">El cliente no tiene teléfono en su contacto: WhatsApp te dejará elegir a quién mandarlo.</p>}
              {byEmail && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-emerald-200 pt-3">
                  <Input type="email" value={emailTo || data?.client_emails[0] || ""} onChange={(ev) => setEmailTo(ev.target.value)} placeholder="correo@del-cliente.com" className="h-9 min-w-0 flex-1 bg-white" autoComplete="off" />
                  <Button size="sm" variant="secondary" disabled={pending || !(emailTo || data?.client_emails[0])} onClick={sendByEmail}>
                    {pending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar por correo
                  </Button>
                  {emailSent && <span className="w-full text-xs text-emerald-800">Enviado a {emailSent}.</span>}
                </div>
              )}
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
                    {m.disabled_at && (
                      <div className="mt-0.5 text-xs font-medium text-amber-700">
                        Desactivado{m.purge_on ? ` · se borra el ${fmtDate(m.purge_on.slice(0, 10))} si no se reactiva la suscripción` : ""}
                      </div>
                    )}
                  </div>
                  {data.canManage && (
                    <div className="flex items-center gap-1">
                      {m.has_password && <SecretField key={fresh?.id === m.id ? fresh.password : m.id} entity="mailbox_password" id={m.id} />}
                      {m.has_password && (
                        <Button size="icon" variant="ghost" aria-label="Mensaje con los accesos" title="Mensaje para WhatsApp con los accesos" className="hover:text-[#1da851]" disabled={pending} onClick={() => share(m)}>
                          <MessageCircle size={15} />
                        </Button>
                      )}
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

          {data && !data.sub_active && (data.items.length > 0 || data.ready) && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Esta suscripción no está activa: sus correos quedan desactivados (el cliente no puede entrar) y se borran solos a los {data.keep_days} días. Al volver a “Activa” se reactivan.
            </p>
          )}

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
