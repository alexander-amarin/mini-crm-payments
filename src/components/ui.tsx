import Link from "next/link";
import type { ReactNode } from "react";
import { addPayment, saveClient, saveInvoice } from "@/lib/actions";
import type { Client, Invoice, Profile, Status } from "@/lib/data";
import { dueLabel, money, STATUS, today } from "@/lib/format";
import { ActionForm, Sheet } from "./forms";

const TONE: Record<Status, string> = {
  issued: "bg-[#e6ecf5] text-[#2c4a78]",
  awaiting: "bg-[#fbf0d3] text-[#775308]",
  partial: "bg-[#e2eef0] text-[#1f5c68]",
  paid: "bg-[#dcf0e4] text-[#1c6141]",
  refunded: "bg-[#ece8ee] text-[#5c4a66]",
};

export function Badge({ status }: { status: Status }) {
  return <span className={`inline-block rounded-md px-2 py-0.5 text-[13px] font-medium whitespace-nowrap ${TONE[status]}`}>{STATUS[status]}</span>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1.5 text-sm font-medium">{label}{children}</label>;
}

export function Title({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere sm:text-3xl">{children}</h1>
      {action}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="card px-5 py-10 text-center text-muted">{children}</p>;
}

/** Фільтри-посилання: стан живе в адресі, тож ним можна поділитися. */
export function Chips({ label, items }: { label: string; items: { href: string; text: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="mb-5 flex flex-wrap gap-2">
      {items.map((item) => (
        <Link key={item.href} href={item.href} aria-current={item.active ? "true" : undefined}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${item.active ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-brand"}`}>
          {item.text}
        </Link>
      ))}
    </nav>
  );
}

export function ManagerFilter({ profiles, path, selected }: { profiles: Profile[]; path: string; selected?: string }) {
  return (
    <Chips label="Фільтр за менеджером" items={[
      { href: path, text: "Усі менеджери", active: !selected },
      ...profiles.filter((p) => p.role === "manager")
        .map((p) => ({ href: `${path}?manager=${p.id}`, text: p.full_name, active: selected === p.id })),
    ]} />
  );
}

export function InvoiceRow({ invoice, showClient }: { invoice: Invoice; showClient?: boolean }) {
  const open = invoice.balance > 0;
  return (
    <li>
      <Link href={`/invoices/${invoice.id}`} className="flex items-start justify-between gap-3 px-4 py-3.5 hover:bg-paper">
        <span className="min-w-0">
          <span className="block font-medium wrap-anywhere">{showClient ? invoice.client_name : invoice.description || "Без опису"}</span>
          <span className="mt-0.5 block text-sm text-muted wrap-anywhere">
            № {invoice.number}{showClient && invoice.description ? ` · ${invoice.description}` : ""}
          </span>
          <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Badge status={invoice.status} />
            {open && <span className={`text-[13px] ${invoice.days_overdue ? "font-medium text-late" : "text-muted"}`}>{dueLabel(invoice)}</span>}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-semibold whitespace-nowrap">{money(invoice.amount)}</span>
          {invoice.status === "partial" && <span className="block text-sm whitespace-nowrap text-muted">залишок {money(invoice.balance)}</span>}
        </span>
      </Link>
    </li>
  );
}

export function PaymentSheet({ invoice, className, label = "Внести оплату" }: { invoice: Invoice; className: string; label?: string }) {
  return (
    <Sheet label={label} title={`Оплата за рахунком № ${invoice.number}`} className={className}>
      <ActionForm action={addPayment} submit="Зберегти оплату">
        <input type="hidden" name="id" value={invoice.id} />
        <p className="text-sm text-muted">Залишок: <b className="text-ink">{money(invoice.balance)}</b></p>
        <Field label="Сума, ₴"><input className="field" name="amount" inputMode="decimal" autoComplete="off" required autoFocus /></Field>
        <Field label="Дата оплати"><input className="field" name="paid_on" type="date" defaultValue={today()} max={today()} required /></Field>
      </ActionForm>
    </Sheet>
  );
}

export function ClientSheet({ profile, profiles, client }: { profile: Profile; profiles: Profile[]; client?: Client }) {
  return (
    <Sheet label={client ? "Змінити" : "Додати клієнта"} title={client ? "Дані клієнта" : "Новий клієнт"} className={`btn ${client ? "btn-quiet" : "btn-primary"}`}>
      <ActionForm action={saveClient} submit="Зберегти">
        {client && <input type="hidden" name="id" value={client.id} />}
        <Field label="Назва або ім'я"><input className="field" name="name" defaultValue={client?.name} maxLength={160} required /></Field>
        <Field label="Телефон"><input className="field" name="phone" type="tel" defaultValue={client?.phone ?? ""} maxLength={40} /></Field>
        {profile.role === "owner" && (
          <Field label="Менеджер">
            <select className="field" name="manager_id" defaultValue={client?.manager_id ?? ""} required>
              {!client && <option value="" disabled>Оберіть менеджера</option>}
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select>
          </Field>
        )}
      </ActionForm>
    </Sheet>
  );
}

export function InvoiceSheet({ clientId, invoice }: { clientId: string; invoice?: Invoice }) {
  return (
    <Sheet label={invoice ? "Змінити" : "Виставити рахунок"} title={invoice ? `Рахунок № ${invoice.number}` : "Новий рахунок"} className={`btn ${invoice ? "btn-quiet" : "btn-primary"}`}>
      <ActionForm action={saveInvoice} submit="Зберегти">
        {invoice && <input type="hidden" name="id" value={invoice.id} />}
        <input type="hidden" name="client_id" value={clientId} />
        <Field label="За що"><input className="field" name="description" defaultValue={invoice?.description} maxLength={300} /></Field>
        <Field label="Сума, ₴"><input className="field" name="amount" inputMode="decimal" autoComplete="off" defaultValue={invoice ? String(invoice.amount).replace(".", ",") : ""} required /></Field>
        <Field label="Оплатити до"><input className="field" name="due_on" type="date" defaultValue={invoice?.due_on} required /></Field>
      </ActionForm>
    </Sheet>
  );
}
