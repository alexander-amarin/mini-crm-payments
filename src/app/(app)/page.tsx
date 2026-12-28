import Link from "next/link";
import { Empty, ManagerFilter, PaymentSheet, Title } from "@/components/ui";
import { getInvoices, getProfiles, requireProfile, type Invoice } from "@/lib/data";
import { clientsCount, date, days, dueLabel, money, sum } from "@/lib/format";

export default async function DebtorsPage({ searchParams }: PageProps<"/">) {
  const profile = await requireProfile();
  const { manager } = await searchParams;
  const selected = profile.role === "owner" && typeof manager === "string" ? manager : undefined;
  const [invoices, profiles] = await Promise.all([getInvoices({ unpaid: true, managerId: selected }), getProfiles()]);

  const byClient = new Map<string, Invoice[]>();
  for (const invoice of invoices) byClient.set(invoice.client_id, [...(byClient.get(invoice.client_id) ?? []), invoice]);
  const debtors = [...byClient.values()]
    .map((items) => ({
      items,
      balance: sum(items.map((i) => i.balance)),
      overdue: Math.max(...items.map((i) => i.days_overdue)),
    }))
    .sort((a, b) => b.overdue - a.overdue || b.balance - a.balance);

  const total = sum(invoices.map((i) => i.balance));
  const late = sum(invoices.filter((i) => i.days_overdue > 0).map((i) => i.balance));

  return (
    <>
      <Title>Хто не оплатив</Title>
      {profile.role === "owner" && <ManagerFilter profiles={profiles} path="/" selected={selected} />}
      {debtors.length === 0 ? <Empty>Боржників немає: усі рахунки оплачено.</Empty> : (
        <>
          <dl className="mb-6 grid grid-cols-2 gap-4">
            <div>
              <dt className="text-sm text-muted">Прострочено</dt>
              <dd className="text-xl font-semibold whitespace-nowrap text-late sm:text-3xl" data-testid="late">{money(late)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">Усього винні, {clientsCount(debtors.length)}</dt>
              <dd className="text-xl font-semibold whitespace-nowrap sm:text-3xl" data-testid="total">{money(total)}</dd>
            </div>
          </dl>
          <ul className="grid gap-4">
            {debtors.map(({ items, balance, overdue }) => {
              const { client_id, client_name, client_phone, manager_name } = items[0];
              return (
                <li key={client_id} className="card overflow-hidden" data-testid="debtor">
                  <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3">
                    <div className="min-w-0">
                      <Link href={`/clients/${client_id}`} className="font-semibold wrap-anywhere hover:text-brand">{client_name}</Link>
                      {profile.role === "owner" && <p className="text-sm text-muted">{manager_name}</p>}
                      {client_phone && <a href={`tel:${client_phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-11 items-center text-sm text-brand underline underline-offset-4">{client_phone}</a>}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-lg font-semibold whitespace-nowrap">{money(balance)}</p>
                      <p className={`mt-1 inline-block rounded-md px-2 py-0.5 text-[13px] font-medium ${overdue ? "bg-late-soft text-late" : "bg-paper text-muted"}`}>
                        {overdue ? `${days(overdue)} прострочки` : dueLabel(items[0])}
                      </p>
                    </div>
                  </div>
                  <ul className="divide-y divide-line border-t border-line">
                    {items.map((invoice) => (
                      <li key={invoice.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <Link href={`/invoices/${invoice.id}`} className="min-w-0 py-1 text-sm hover:text-brand">
                          <span className="block wrap-anywhere">№ {invoice.number} · {invoice.description || "Без опису"}</span>
                          <span className="block text-muted">
                            {money(invoice.balance)} · до {date(invoice.due_on)}
                          </span>
                          {items.length > 1 && <span className={`block ${invoice.days_overdue ? "text-late" : "text-muted"}`}>{dueLabel(invoice)}</span>}
                        </Link>
                        <PaymentSheet invoice={invoice} label="Оплата" className="btn btn-quiet shrink-0" />
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
