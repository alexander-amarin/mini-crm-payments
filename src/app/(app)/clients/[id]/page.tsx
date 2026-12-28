import Link from "next/link";
import { ClientSheet, Empty, InvoiceRow, InvoiceSheet, Title } from "@/components/ui";
import { getClient, getInvoices, getProfiles, requireProfile } from "@/lib/data";
import { money, sum } from "@/lib/format";

export default async function ClientPage({ params }: PageProps<"/clients/[id]">) {
  const { id } = await params;
  const profile = await requireProfile();
  const client = await getClient(id);
  const [invoices, profiles] = await Promise.all([getInvoices({ clientId: id }), getProfiles()]);
  return (
    <>
      <Link href="/clients" className="inline-flex min-h-11 items-center text-sm text-brand">← Клієнти</Link>
      <Title action={<ClientSheet profile={profile} profiles={profiles} client={client} />}>{client.name}</Title>
      <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-3 text-sm">
        <div><dt className="text-muted">Залишок до оплати</dt><dd className="text-xl font-semibold">{money(sum(invoices.map((i) => i.balance)))}</dd></div>
        <div><dt className="text-muted">Менеджер</dt><dd className="py-1">{profiles.find((p) => p.id === client.manager_id)?.full_name}</dd></div>
        {client.phone && <div><dt className="text-muted">Телефон</dt><dd><a className="inline-block py-1 text-brand underline underline-offset-4" href={`tel:${client.phone.replace(/[^\d+]/g, "")}`}>{client.phone}</a></dd></div>}
      </dl>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Рахунки</h2>
        <InvoiceSheet clientId={id} />
      </div>
      {invoices.length === 0
        ? <Empty>Рахунків ще немає.</Empty>
        : <ul className="card divide-y divide-line overflow-hidden">{invoices.map((i) => <InvoiceRow key={i.id} invoice={i} />)}</ul>}
    </>
  );
}
