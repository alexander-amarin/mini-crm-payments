import Link from "next/link";
import { ActionForm, Sheet } from "@/components/forms";
import { Badge, Field, InvoiceSheet, PaymentSheet, Title } from "@/components/ui";
import { refundInvoice, setState, voidPayment } from "@/lib/actions";
import { getInvoice, requireProfile } from "@/lib/data";
import { date, dueLabel, money } from "@/lib/format";

export default async function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  const { id } = await params;
  const profile = await requireProfile();
  const { invoice, payments } = await getInvoice(id);
  const refunded = invoice.status === "refunded";
  const unpaid = invoice.status === "issued" || invoice.status === "awaiting";
  const next = invoice.status === "issued" ? "awaiting" : "issued";

  return (
    <>
      <Link href={`/clients/${invoice.client_id}`} className="inline-flex min-h-11 items-center text-sm text-brand">← {invoice.client_name}</Link>
      <Title action={!refunded && <InvoiceSheet clientId={invoice.client_id} invoice={invoice} />}>Рахунок № {invoice.number}</Title>

      <section className="card p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span data-testid="status"><Badge status={invoice.status} /></span>
          {invoice.balance > 0 && <span className={`text-sm ${invoice.days_overdue ? "font-medium text-late" : "text-muted"}`}>{dueLabel(invoice)}</span>}
        </div>
        <p className="mt-4 text-sm text-muted">Залишок</p>
        <p className="text-4xl font-semibold tracking-tight" data-testid="balance">{money(invoice.balance)}</p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="h-full bg-brand" style={{ width: `${Math.min(100, (invoice.paid / invoice.amount) * 100)}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted">Сплачено {money(invoice.paid)} з {money(invoice.amount)}</p>

        <dl className="mt-5 grid gap-x-6 gap-y-3 border-t border-line pt-4 text-sm sm:grid-cols-3">
          <div><dt className="text-muted">За що</dt><dd className="wrap-anywhere">{invoice.description || "Без опису"}</dd></div>
          <div><dt className="text-muted">Оплатити до</dt><dd>{date(invoice.due_on)}</dd></div>
          <div><dt className="text-muted">Менеджер</dt><dd>{invoice.manager_name}</dd></div>
          {refunded && <div className="sm:col-span-3"><dt className="text-muted">Причина повернення</dt><dd className="wrap-anywhere">{invoice.refund_reason}</dd></div>}
        </dl>

        {invoice.balance > 0 && (
          <div className="mt-5 grid gap-3 sm:flex">
            <PaymentSheet invoice={invoice} className="btn btn-primary" />
            {unpaid && (
              <ActionForm action={setState} tone="quiet" submit={next === "awaiting" ? "Позначити «Очікуємо»" : "Повернути у «Виставлено»"}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="state" value={next} />
              </ActionForm>
            )}
          </div>
        )}
      </section>

      <h2 className="mt-8 mb-3 text-lg font-semibold">Оплати</h2>
      {payments.length === 0 ? <p className="text-muted">Оплат ще не було.</p> : (
        <ul className="card divide-y divide-line">
          {payments.map((payment) => (
            <li key={payment.id} className="flex min-h-16 items-center justify-between gap-3 px-4 py-2" data-testid="payment">
              <span>
                <span className={`block font-medium ${payment.voided_at ? "text-muted line-through" : ""}`}>{money(payment.amount)}</span>
                <span className="text-sm text-muted">{date(payment.paid_on)}{payment.voided_at ? " · скасовано" : ""}</span>
              </span>
              {!payment.voided_at && !refunded && (
                <Sheet label="Скасувати" title="Скасувати оплату?" className="min-h-11 cursor-pointer px-2 text-sm text-late">
                  <ActionForm action={voidPayment} submit="Скасувати оплату" tone="danger">
                    <input type="hidden" name="id" value={payment.id} />
                    <p className="text-sm">{money(payment.amount)} від {date(payment.paid_on)} повернеться в залишок. Запис лишиться в історії.</p>
                  </ActionForm>
                </Sheet>
              )}
            </li>
          ))}
        </ul>
      )}

      {profile.role === "owner" && !refunded && invoice.paid > 0 && (
        <div className="mt-8">
          <Sheet label="Оформити повернення" title={`Повернення за рахунком № ${invoice.number}`} className="btn btn-quiet text-late">
            <ActionForm action={refundInvoice} submit="Оформити повернення" tone="danger">
              <input type="hidden" name="id" value={id} />
              <p className="text-sm">Клієнту повертають {money(invoice.paid)}. Рахунок закриється: нові оплати й зміни будуть неможливі.</p>
              <Field label="Причина"><input className="field" name="reason" maxLength={300} required /></Field>
            </ActionForm>
          </Sheet>
        </div>
      )}
    </>
  );
}
