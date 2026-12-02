"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { quickCreateClient, saveSubscription, type SubscriptionState } from "@/lib/actions";
import { localPartFor } from "@/lib/mailbox-names";
import { ComboSelect } from "@/components/ui/ComboSelect";
import { splitEmails } from "@/lib/emails";
import { addMonthsISO, todayISO } from "@/lib/format";
import { CURRENCIES, PRODUCTS_BY_PROVIDER, SUB_PLANS, SUB_STATUS, type Option, type Provider, type Subscription } from "@/lib/types";
import { TermSelect } from "@/components/ui/TermSelect";

/** Renovación = compra + vigencia en meses + meses gratis de promoción. */
function renewalFor(purchasedAt: string, months: number, promoMonths: number): string {
  return addMonthsISO(purchasedAt, months + promoMonths);
}

/** Devuelve la vigencia (en meses) si la renovación coincide con compra + N meses + promo; si no, "". */
function termFor(purchasedAt: string, renewsAt: string, promoMonths: number): string {
  if (!purchasedAt || !renewsAt) return "";
  for (let m = 1; m <= 120; m++) if (renewalFor(purchasedAt, m, promoMonths) === renewsAt) return String(m);
  return "";
}

const toMonths = (v: string) => Math.max(0, Math.floor(Number(v) || 0));
import { Button } from "@/components/ui/Button";
import { Field, FormError, Input, Textarea } from "@/components/ui/Fields";
import { SubmitButton } from "@/components/ui/SubmitButton";

export function SubscriptionForm({
  subscription: sub,
  accounts,
  clients,
  mailReady = false,
  onDone,
  onCancel,
}: {
  subscription: Subscription | null;
  accounts: Option[];
  clients: Option[];
  /** Servidor de correo conectado: ofrece generar el correo PGPM al registrar. */
  mailReady?: boolean;
  /** Con `made`, la suscripción recién creada pidió correo PGPM: se abren sus accesos. */
  onDone: (made?: { id: string; client: string | null; error?: string }) => void;
  onCancel: () => void;
}) {
  const [state, action] = useActionState<SubscriptionState, FormData>(saveSubscription, null);
  const [accountId, setAccountId] = useState(sub?.account_id ?? accounts[0]?.value ?? "");
  const [clientId, setClientId] = useState<string>(sub?.client_id ?? "");
  const [clientList, setClientList] = useState<Option[]>(clients);
  const [plan, setPlan] = useState<string>(sub?.plan ?? "individual");
  const [status, setStatus] = useState<string>(sub?.status ?? "active");
  const [currency, setCurrency] = useState<string>(sub?.currency ?? "MXN");
  const [emailText, setEmailText] = useState<string>(sub?.email ?? "");
  const [seatsText, setSeatsText] = useState<string>(String(sub?.seats ?? 1));
  const emailCount = splitEmails(emailText).length;
  const seatCount = Math.max(1, Math.floor(Number(seatsText) || 1));
  const [purchasedAt, setPurchasedAt] = useState<string>(sub?.purchased_at ?? todayISO());
  const [renewsAt, setRenewsAt] = useState<string>(sub?.renews_at ?? "");
  const [promo, setPromo] = useState<string>(sub?.promo_months ? String(sub.promo_months) : "");
  const [term, setTerm] = useState<string>(() => termFor(sub?.purchased_at ?? "", sub?.renews_at ?? "", sub?.promo_months ?? 0));
  const applyTerm = (t: string, from: string, promoMonths: number) => {
    setTerm(t);
    if (t && from) setRenewsAt(renewalFor(from, Number(t), promoMonths));
  };
  const [wantMail, setWantMail] = useState(false);
  const [mailLocal, setMailLocal] = useState("");
  const clientLabel = clientList.find((c) => c.value === clientId)?.label ?? null;
  useEffect(() => {
    if (!state?.ok) return;
    onDone(state.mailbox_for ? { id: state.mailbox_for, client: clientLabel, error: state.mailbox_error } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al terminar de guardar
  }, [state]);
  const e = state?.errors ?? {};

  const provider = (accounts.find((a) => a.value === accountId)?.meta ?? "Otro") as Provider;
  const catalog = useMemo(() => PRODUCTS_BY_PROVIDER[provider] ?? [], [provider]);
  const [checked, setChecked] = useState<Set<string>>(() => new Set(sub?.products ?? []));
  const [extra, setExtra] = useState<string>(() => (sub?.products ?? []).filter((p) => !(PRODUCTS_BY_PROVIDER[(accounts.find((a) => a.value === (sub?.account_id ?? accounts[0]?.value ?? ""))?.meta ?? "Otro") as Provider] ?? []).includes(p)).join(", "));
  const toggleProduct = (p: string) =>
    setChecked((c) => {
      const n = new Set(c);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });
  // Suite / colección completa = todos los programas del catálogo marcados.
  const choosePlan = (k: string) => {
    setPlan(k);
    if (k === "suite") {
      setChecked(new Set(catalog));
      setExtra((x) => x.split(",").map((s) => s.trim()).filter((s) => s && !/sin especificar/i.test(s)).join(", "));
    }
  };

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={sub?.id ?? ""} />
      <FormError message={state?.error} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Cuenta" error={e.account_id}>
          <ComboSelect
            name="account_id"
            value={accountId}
            onChange={setAccountId}
            options={accounts.map((a) => ({ value: a.value, label: a.label, hint: a.meta }))}
            placeholder={accounts.length === 0 ? "Primero crea una cuenta" : "Buscar cuenta…"}
            required
          />
        </Field>
        <Field label="Cliente" error={e.client_id} hint="Escribe para buscar; si no existe, lo creas desde aquí.">
          <ComboSelect
            name="client_id"
            value={clientId}
            onChange={setClientId}
            options={clientList}
            emptyLabel="Sin asignar"
            placeholder="Buscar cliente…"
            createLabel="Crear cliente"
            onCreate={async (label) => {
              const res = await quickCreateClient(label);
              if (!res.ok) throw new Error(res.error);
              setClientList((l) => (l.some((c) => c.value === res.value) ? l : [...l, { value: res.value, label: res.label }]));
              return { value: res.value, label: res.label };
            }}
          />
        </Field>
      </div>

      <Field
        label="Correos de la suscripción"
        error={e.emails}
        hint={
          emailCount > 1
            ? `${emailCount} correos → ${Math.max(emailCount, seatCount)} puestos. Todos reciben los recordatorios. Se guardan cifrados.`
            : "Uno o varios, separados por coma. Si son varios, los puestos se ajustan solos. Se guardan cifrados."
        }
      >
        <Textarea
          name="email"
          inputMode="email"
          autoComplete="off"
          value={emailText}
          onChange={(ev) => setEmailText(ev.target.value)}
          placeholder="usuario1@correo.com, usuario2@correo.com"
          className="min-h-[44px]"
          rows={emailCount > 1 ? Math.min(6, emailCount) : 1}
        />
      </Field>

      {!sub && mailReady && (
        <div className="rounded-lg border border-slate-200 p-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-navy-900">
            <input type="checkbox" name="mailbox" checked={wantMail} onChange={(ev) => setWantMail(ev.target.checked)} className="accent-brand" />
            Generar correo PGPM para este cliente
          </label>
          <p className="mt-1 text-xs text-slate-400">Crea un buzón nuevo con su contraseña en el servidor de correo. Es aparte de los correos de arriba.</p>
          {wantMail && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Usuario del correo" hint="Vacío: se arma con el nombre del cliente; si ya tiene uno, lleva un distintivo (2, 3…).">
                <Input name="mailbox_local" value={mailLocal} onChange={(ev) => setMailLocal(ev.target.value.toLowerCase().replace(/\s+/g, ""))} placeholder={clientLabel ? localPartFor(clientLabel) : "automático"} autoComplete="off" spellCheck={false} />
              </Field>
              <Field label="Contraseña" hint="Vacía: se genera una segura.">
                <Input name="mailbox_password" placeholder="Automática" autoComplete="off" spellCheck={false} />
              </Field>
            </div>
          )}
        </div>
      )}

      <Field label="Alcance" error={e.plan}>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(SUB_PLANS).map(([k, v]) => (
            <label
              key={k}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                plan === k ? "border-brand bg-brand-light text-navy-900" : "border-slate-200 hover:bg-navy-50"
              }`}
            >
              <input type="radio" name="plan" value={k} checked={plan === k} onChange={() => choosePlan(k)} className="accent-brand" />
              {v}
            </label>
          ))}
        </div>
      </Field>

      <Field label="Programas incluidos" error={e.products} hint={plan === "suite" ? "Suite completa: se marcan todos los programas del catálogo." : undefined}>
        {catalog.length > 0 ? (
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 p-3 sm:grid-cols-3">
            {catalog.map((p) => (
              <label key={p} className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" name="products" value={p} checked={checked.has(p)} onChange={() => toggleProduct(p)} className="accent-brand" />
                {p}
              </label>
            ))}
          </div>
        ) : null}
        <Input
          name="products_extra"
          value={extra}
          onChange={(ev) => setExtra(ev.target.value)}
          placeholder={catalog.length ? "Otros programas, separados por coma" : "Programas, separados por coma"}
          className="mt-2"
        />
      </Field>

      <Field label="Puestos / usuarios" error={e.seats} hint={emailCount > seatCount ? `Se guardará con ${emailCount}, uno por cada correo.` : undefined}>
        <Input name="seats" type="number" min={1} value={seatsText} onChange={(ev) => setSeatsText(ev.target.value)} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Fecha de compra" error={e.purchased_at}>
          <Input
            name="purchased_at"
            type="date"
            value={purchasedAt}
            onChange={(ev) => {
              setPurchasedAt(ev.target.value);
              if (term) applyTerm(term, ev.target.value, toMonths(promo));
            }}
          />
        </Field>
        <Field label="Vigencia" hint="Calcula la renovación desde la fecha de compra. Escribe otra, p. ej. 18 o 5 años.">
          <TermSelect name="term_months" value={term} emptyLabel="Manual" onChange={(v) => applyTerm(v, purchasedAt, toMonths(promo))} />
        </Field>
        <Field label="Fecha de renovación" error={e.renews_at}>
          <Input
            name="renews_at"
            type="date"
            value={renewsAt}
            onChange={(ev) => {
              setRenewsAt(ev.target.value);
              setTerm(termFor(purchasedAt, ev.target.value, toMonths(promo)));
            }}
          />
        </Field>
      </div>

      <Field label="Meses gratis de promoción" error={e.promo_months} hint="Se suman a la vigencia al calcular la renovación. Deja 0 si no aplica.">
        <Input
          name="promo_months"
          type="number"
          min={0}
          max={24}
          step={1}
          value={promo}
          placeholder="0"
          onChange={(ev) => {
            setPromo(ev.target.value);
            if (term) applyTerm(term, purchasedAt, toMonths(ev.target.value));
            else setTerm(termFor(purchasedAt, renewsAt, toMonths(ev.target.value)));
          }}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Te costó" error={e.cost}>
          <Input name="cost" type="number" step="0.01" min={0} defaultValue={sub?.cost ?? ""} placeholder="0.00" />
        </Field>
        <Field label="Lo vendiste en" error={e.price}>
          <Input name="price" type="number" step="0.01" min={0} defaultValue={sub?.price ?? ""} placeholder="0.00" />
        </Field>
        <Field label="Moneda" error={e.currency}>
          <ComboSelect name="currency" value={currency} onChange={setCurrency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} placeholder="Moneda" />
        </Field>
      </div>

      <Field label="Estado" error={e.status}>
        <ComboSelect name="status" value={status} onChange={setStatus} options={Object.entries(SUB_STATUS).map(([k, v]) => ({ value: k, label: v }))} placeholder="Estado" />
      </Field>

      <Field label="Notas" error={e.notes} hint="Se guardan cifradas.">
        <Textarea name="notes" defaultValue={sub?.notes ?? ""} />
      </Field>

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <SubmitButton>{sub ? "Guardar cambios" : "Registrar suscripción"}</SubmitButton>
      </div>
    </form>
  );
}
