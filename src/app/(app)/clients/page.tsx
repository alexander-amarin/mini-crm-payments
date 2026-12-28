import Link from "next/link";
import { ClientSheet, Empty, ManagerFilter, Title } from "@/components/ui";
import { getClients, getInvoices, getProfiles, requireProfile } from "@/lib/data";
import { money, sum } from "@/lib/format";

export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  const profile = await requireProfile();
  const { manager } = await searchParams;
  const selected = profile.role === "owner" && typeof manager === "string" ? manager : undefined;
  const [clients, unpaid, profiles] = await Promise.all([getClients(selected), getInvoices({ unpaid: true }), getProfiles()]);
  return (
    <>
      <Title action={<ClientSheet profile={profile} profiles={profiles} />}>Клієнти</Title>
      {profile.role === "owner" && <ManagerFilter profiles={profiles} path="/clients" selected={selected} />}
      {clients.length === 0 ? <Empty>Клієнтів ще немає. Додайте першого.</Empty> : (
        <ul className="card divide-y divide-line overflow-hidden">
          {clients.map((client) => {
            const debt = sum(unpaid.filter((i) => i.client_id === client.id).map((i) => i.balance));
            return (
              <li key={client.id}>
                <Link href={`/clients/${client.id}`} className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-paper">
                  <span className="min-w-0">
                    <span className="block font-medium wrap-anywhere">{client.name}</span>
                    {profile.role === "owner" && <span className="block text-sm text-muted">{profiles.find((p) => p.id === client.manager_id)?.full_name}</span>}
                  </span>
                  <span className={`shrink-0 whitespace-nowrap ${debt ? "font-semibold" : "text-sm text-muted"}`}>{debt ? money(debt) : "боргу немає"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
