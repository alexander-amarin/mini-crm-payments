import { Chips, Empty, InvoiceRow, Title } from "@/components/ui";
import { getInvoices, type Status } from "@/lib/data";
import { STATUS } from "@/lib/format";

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const { status } = await searchParams;
  const selected = typeof status === "string" && status in STATUS ? (status as Status) : undefined;
  const invoices = await getInvoices({ status: selected });
  return (
    <>
      <Title>Рахунки</Title>
      <Chips label="Фільтр за статусом" items={[
        { href: "/invoices", text: "Усі", active: !selected },
        ...Object.entries(STATUS).map(([key, text]) => ({ href: `/invoices?status=${key}`, text, active: selected === key })),
      ]} />
      {invoices.length === 0
        ? <Empty>Рахунків немає. Новий рахунок виставляють на сторінці клієнта.</Empty>
        : <ul className="card divide-y divide-line overflow-hidden">{invoices.map((i) => <InvoiceRow key={i.id} invoice={i} showClient />)}</ul>}
    </>
  );
}
