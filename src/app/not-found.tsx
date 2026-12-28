import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">Сторінку не знайдено</h1>
      <p className="text-muted">Запису немає або він належить іншому менеджеру.</p>
      <Link href="/" className="btn btn-primary">До списку боржників</Link>
    </main>
  );
}
