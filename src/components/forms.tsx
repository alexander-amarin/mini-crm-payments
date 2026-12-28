"use client";

import { createContext, startTransition, useActionState, useContext, useId, useRef, useState, type ReactNode } from "react";
import type { Result } from "@/lib/actions";

const CloseContext = createContext<(() => void) | null>(null);

/** Кнопка, що відкриває форму: знизу на телефоні, по центру на комп'ютері. */
export function Sheet({ label, title, className, children }: {
  label: ReactNode; title: string; className: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const titleId = useId();
  return (
    <>
      <button type="button" className={className} onClick={() => { setOpen(true); ref.current?.showModal(); }}>{label}</button>
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
        className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-full rounded-t-2xl bg-white p-0 text-ink backdrop:bg-ink/50 sm:my-auto sm:max-w-md sm:rounded-2xl"
      >
        <div className="p-5 pb-8 sm:pb-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
            <button type="button" onClick={() => ref.current?.close()} className="-mt-2 -mr-2 min-h-11 px-3 text-muted">Закрити</button>
          </div>
          {open && <CloseContext value={() => ref.current?.close()}>{children}</CloseContext>}
        </div>
      </dialog>
    </>
  );
}

/** Форма з помилкою під полями. При помилці введене не стирається. */
export function ActionForm({ action, submit, tone = "primary", children }: {
  action: (form: FormData) => Promise<Result>; submit: string; tone?: "primary" | "danger" | "quiet"; children?: ReactNode;
}) {
  const close = useContext(CloseContext);
  const [state, run, pending] = useActionState(async (_: Result, form: FormData) => {
    const result = await action(form);
    if (!result?.error) close?.();
    return result ?? {};
  }, {});
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        if (!pending) startTransition(() => run(form));
      }}
    >
      {children}
      {state.error && <p role="alert" className="rounded-lg bg-late-soft px-3 py-2 text-sm text-late">{state.error}</p>}
      <button disabled={pending} className={`btn w-full btn-${tone}`}>{pending ? "Зберігаємо…" : submit}</button>
    </form>
  );
}
