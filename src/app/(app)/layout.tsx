import { Nav } from "@/components/nav";
import { logout } from "@/lib/actions";
import { requireProfile } from "@/lib/data";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  return (
    <>
      <header className="bg-ink text-white">
        <div className="mx-auto flex min-h-14 max-w-4xl items-center justify-between gap-4 px-4">
          <p className="min-w-0 text-sm leading-tight sm:order-2 sm:ml-auto sm:text-right">
            <span className="block truncate font-medium">{profile.full_name}</span>
            <span className="text-white/70">{profile.role === "owner" ? "Власник" : "Менеджер"}</span>
          </p>
          <Nav />
          <form action={logout} className="sm:order-3"><button className="min-h-11 cursor-pointer px-2 text-sm text-white/80 hover:text-white">Вийти</button></form>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 pt-6 pb-28 sm:pt-10 sm:pb-16">{children}</main>
    </>
  );
}
