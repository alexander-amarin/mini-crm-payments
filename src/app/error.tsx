"use client";

export default function ErrorPage() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">Не вдалося завантажити дані</h1>
      <p className="text-muted">Перевірте з&apos;єднання та спробуйте ще раз.</p>
      <button className="btn btn-primary" onClick={() => location.reload()}>Оновити</button>
    </main>
  );
}
