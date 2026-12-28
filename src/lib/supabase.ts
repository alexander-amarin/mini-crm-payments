import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Клієнт від імені користувача: усі запити проходять через права доступу в базі. */
export async function db() {
  const store = await cookies();
  return createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => {
        try {
          items.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Серверний компонент не може писати cookies, сесію оновлює proxy.ts.
        }
      },
    },
  });
}
