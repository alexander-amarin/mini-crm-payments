/**
 * Демодані: власник, два менеджери, 8 клієнтів і 15 рахунків у всіх статусах.
 * Дати рахуються від сьогодні, тому прострочка завжди виглядає живою.
 *
 *   npm run seed                 локальна база (.env.local)
 *   npm run seed:cloud           хмарна база (.env.cloud)
 *   ... -- --reset               спершу стерти наявні клієнти, рахунки та платежі
 */
import { createClient } from "@supabase/supabase-js";

function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Не задано ${name}`);
  return value;
}

const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

function must<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  return res.data as NonNullable<T>;
}

/** Дата за Києвом зі зсувом у днях. */
function day(offset: number) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

async function ensureUser(email: string, password: string, full_name: string, role: "owner" | "manager") {
  const list = await db.auth.admin.listUsers({ perPage: 1000 });
  if (list.error) throw list.error;
  let id = list.data.users.find((u) => u.email === email)?.id;
  if (id) {
    const { error } = await db.auth.admin.updateUserById(id, { password });
    if (error) throw error;
  } else {
    const created = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw created.error;
    id = created.data.user.id;
  }
  must(await db.from("profiles").upsert({ id, full_name, role }).select());
  return id;
}

type Demo = {
  description: string;
  amount: number;
  due: number;
  state?: "issued" | "awaiting";
  payments?: [amount: number, day: number][];
  refund?: string;
};

async function main() {
  const { count, error } = await db.from("clients").select("id", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  if (count) {
    if (!process.argv.includes("--reset")) {
      console.log(`У базі вже є клієнти (${count}). Щоб перезаписати їх, додайте -- --reset`);
      return;
    }
    for (const table of ["payments", "invoices", "clients"]) {
      must(await db.from(table).delete().not("id", "is", null).select("id"));
    }
  }

  const owner = await ensureUser(env("DEMO_OWNER_EMAIL"), env("DEMO_OWNER_PASSWORD"), "Ірина Власенко", "owner");
  const andriy = await ensureUser(env("DEMO_MANAGER_EMAIL"), env("DEMO_MANAGER_PASSWORD"), "Андрій Коваль", "manager");
  const maria = await ensureUser(env("DEMO_MANAGER2_EMAIL"), env("DEMO_MANAGER2_PASSWORD"), "Марія Бондар", "manager");

  const demo: [manager: string, name: string, phone: string, invoices: Demo[]][] = [
    [andriy, "Кав'ярня «Зерно»", "+380 00 000 00 01", [
      { description: "Сайт-меню, 1 етап", amount: 24000, due: -34, payments: [[8000, -40], [6000, -12]] },
      { description: "Підтримка сайту", amount: 4500, due: -6, state: "awaiting" },
    ]],
    [andriy, "Стоматологія «Усмішка»", "+380 00 000 00 02", [
      { description: "Онлайн-запис пацієнтів", amount: 38500, due: -15, state: "awaiting" },
      { description: "Налаштування CRM", amount: 18000, due: -45, payments: [[18000, -47]] },
    ]],
    [andriy, "ФОП Гнатюк О. П.", "+380 00 000 00 03", [
      { description: "Інтеграція з поштою", amount: 7200, due: 9 },
    ]],
    [andriy, "Автосервіс «Гараж 7»", "+380 00 000 00 04", [
      { description: "Облік запчастин", amount: 31000, due: -20, payments: [[15500, -30], [15500, -19]] },
      { description: "Навчання персоналу", amount: 6000, due: -25, payments: [[6000, -28]], refund: "Навчання скасовано за згодою сторін" },
    ]],
    [maria, "Меблі «Дубок»", "+380 00 000 00 05", [
      { description: "ERP для складу, аванс", amount: 86000, due: -61, payments: [[30000, -58]] },
      { description: "ERP для складу, 2 етап", amount: 54000, due: 14 },
    ]],
    [maria, "Агрофірма «Лан»", "+380 00 000 00 06", [
      { description: "Звіти по врожаю", amount: 42750.5, due: -3, state: "awaiting" },
      { description: "Аудит процесів", amount: 15000, due: -30, payments: [[15000, -31]] },
    ]],
    [maria, "Школа англійської Bright", "+380 00 000 00 07", [
      { description: "Чат-бот для запису", amount: 19800, due: 0, payments: [[9900, -10]] },
      { description: "Розсилка учням", amount: 5200, due: 5, state: "awaiting" },
    ]],
    [maria, "Доставка «Швидко»", "+380 00 000 00 08", [
      { description: "ШІ-агент для дзвінків", amount: 67000, due: -8, payments: [[20000, -20], [20000, -9], [10000, -2]] },
      { description: "Технічна підтримка", amount: 9000, due: -50, payments: [[9000, -52]] },
    ]],
  ];

  for (const [manager_id, name, phone, invoices] of demo) {
    const client = must(await db.from("clients").insert({ name, phone, manager_id }).select("id").single());
    for (const inv of invoices) {
      const invoice = must(await db.from("invoices").insert({
        client_id: client.id,
        description: inv.description,
        amount: inv.amount,
        due_on: day(inv.due),
        state: inv.state ?? "issued",
      }).select("id").single());
      if (inv.payments) {
        must(await db.from("payments").insert(inv.payments.map(([amount, offset]) => ({
          invoice_id: invoice.id, amount, paid_on: day(offset), created_by: manager_id,
        }))).select("id"));
      }
      if (inv.refund) {
        must(await db.from("invoices").update({
          state: "refunded", refund_reason: inv.refund, refunded_at: new Date().toISOString(), refunded_by: owner,
        }).eq("id", invoice.id).select("id"));
      }
    }
  }
  console.log("Готово: 3 користувачі, 8 клієнтів, 15 рахунків.");
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
