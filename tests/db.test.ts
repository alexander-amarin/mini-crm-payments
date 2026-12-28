/** Розрахунки та права доступу: справжні запити до локальної Supabase. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.SUPABASE_URL!;
const publishable = process.env.SUPABASE_PUBLISHABLE_KEY!;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) {
  throw new Error("Тести запускаються лише на локальній базі");
}
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, options);
const anon = createClient(url, publishable, options);

type User = { id: string; db: SupabaseClient };
let owner: User, a: User, b: User;
let clientA: string, clientB: string;

const day = (offset: number) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv" }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
};

async function makeUser(role: "owner" | "manager"): Promise<User> {
  const email = `test-${randomUUID()}@example.com`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const id = data.user.id;
  const profile = await admin.from("profiles").insert({ id, full_name: `Тест ${role}`, role });
  if (profile.error) throw profile.error;
  const db = createClient(url, publishable, options);
  const login = await db.auth.signInWithPassword({ email, password });
  if (login.error) throw login.error;
  return { id, db };
}

async function makeClient(user: User) {
  const { data, error } = await user.db.from("clients")
    .insert({ name: "Тестовий клієнт", manager_id: user.id }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

async function makeInvoice(user: User, client_id: string, amount = 10000, due = -5) {
  const { data, error } = await user.db.from("invoices")
    .insert({ client_id, amount, due_on: day(due) }).select("id").single();
  if (error) throw error;
  return data.id as string;
}

const pay = (user: User, p_invoice: string, p_amount: number | string, p_paid_on = day(0)) =>
  user.db.rpc("add_payment", { p_invoice, p_amount, p_paid_on });

async function overview(user: User, id: string) {
  const { data, error } = await user.db.from("invoice_overview").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

beforeAll(async () => {
  [owner, a, b] = await Promise.all([makeUser("owner"), makeUser("manager"), makeUser("manager")]);
  [clientA, clientB] = await Promise.all([makeClient(a), makeClient(b)]);
});

afterAll(async () => {
  const { data } = await admin.from("invoices").select("id").in("client_id", [clientA, clientB]);
  const ids = (data ?? []).map((i) => i.id);
  await admin.from("payments").delete().in("invoice_id", ids);
  await admin.from("invoices").delete().in("id", ids);
  await admin.from("clients").delete().in("id", [clientA, clientB]);
  for (const u of [owner, a, b]) await admin.auth.admin.deleteUser(u.id);
});

describe("розрахунки", () => {
  it("кілька часткових оплат зменшують залишок до «оплачено»", async () => {
    const id = await makeInvoice(a, clientA);
    expect(await overview(a, id)).toMatchObject({ status: "issued", balance: 10000, days_overdue: 5 });
    await pay(a, id, 3000);
    await pay(a, id, 2000);
    expect(await overview(a, id)).toMatchObject({ status: "partial", paid: 5000, balance: 5000 });
    await pay(a, id, 5000);
    expect(await overview(a, id)).toMatchObject({ status: "paid", balance: 0, days_overdue: 0 });
  });

  it("копійки не губляться", async () => {
    const id = await makeInvoice(a, clientA, 0.3);
    await pay(a, id, "0.10");
    await pay(a, id, "0.20");
    expect(await overview(a, id)).toMatchObject({ status: "paid", balance: 0 });
  });

  it("відхиляє переплату, нуль, мінус, зайві копійки та майбутню дату", async () => {
    const id = await makeInvoice(a, clientA, 100);
    for (const amount of [100.01, 0, -5, 1.005]) {
      expect((await pay(a, id, amount)).error, String(amount)).not.toBeNull();
    }
    expect((await pay(a, id, 10, day(1))).error).not.toBeNull();
    expect(await overview(a, id)).toMatchObject({ paid: 0, balance: 100 });
  });

  it("десять одночасних платежів не перевищують суму рахунку", async () => {
    const id = await makeInvoice(a, clientA, 100);
    const results = await Promise.all(Array.from({ length: 10 }, () => pay(a, id, 60)));
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    expect(await overview(a, id)).toMatchObject({ paid: 60, balance: 40 });
  });

  it("скасований платіж повертає залишок і лишається в історії", async () => {
    const id = await makeInvoice(a, clientA, 100);
    const { data: payment } = await pay(a, id, 100);
    expect((await a.db.rpc("void_payment", { p_payment: payment })).error).toBeNull();
    expect((await a.db.rpc("void_payment", { p_payment: payment })).error).not.toBeNull();
    expect(await overview(a, id)).toMatchObject({ status: "issued", balance: 100 });
    const { data } = await a.db.from("payments").select("voided_at").eq("invoice_id", id);
    expect(data).toHaveLength(1);
    expect(data![0].voided_at).not.toBeNull();
  });

  it("суму рахунку не можна зменшити нижче сплаченого", async () => {
    const id = await makeInvoice(a, clientA, 100);
    await pay(a, id, 60);
    expect((await a.db.from("invoices").update({ amount: 50 }).eq("id", id)).error).not.toBeNull();
    expect((await a.db.from("invoices").update({ amount: 60 }).eq("id", id)).error).toBeNull();
    expect(await overview(a, id)).toMatchObject({ status: "paid" });
  });

  it("прострочка: вчора 1 день, сьогодні та завтра 0", async () => {
    for (const [due, expected] of [[-1, 1], [0, 0], [1, 0]]) {
      const id = await makeInvoice(a, clientA, 100, due);
      expect(await overview(a, id)).toMatchObject({ days_overdue: expected });
    }
  });
});

describe("права", () => {
  it("менеджер не бачить чужих клієнтів, рахунків і платежів", async () => {
    const id = await makeInvoice(b, clientB);
    await pay(b, id, 100);
    expect((await a.db.from("clients").select("id").eq("id", clientB)).data).toEqual([]);
    expect((await a.db.from("invoices").select("id").eq("id", id)).data).toEqual([]);
    expect((await a.db.from("payments").select("id").eq("invoice_id", id)).data).toEqual([]);
    expect(await overview(a, id)).toBeNull();
  });

  it("менеджер не змінює чуже", async () => {
    const id = await makeInvoice(b, clientB);
    const { data: payment } = await pay(b, id, 100);
    expect((await a.db.from("clients").update({ name: "злам" }).eq("id", clientB).select()).data).toEqual([]);
    expect((await a.db.from("invoices").update({ amount: 1 }).eq("id", id).select("id")).data).toEqual([]);
    expect((await a.db.from("invoices").insert({ client_id: clientB, amount: 1, due_on: day(0) })).error).not.toBeNull();
    expect((await pay(a, id, 1)).error).not.toBeNull();
    expect((await a.db.rpc("void_payment", { p_payment: payment })).error).not.toBeNull();
    expect(await overview(b, id)).toMatchObject({ amount: 10000, paid: 100, client_name: "Тестовий клієнт" });
  });

  it("менеджер не ставить «повернення» жодним шляхом", async () => {
    const id = await makeInvoice(a, clientA);
    await pay(a, id, 100);
    expect((await a.db.rpc("refund_invoice", { p_invoice: id, p_reason: "x" })).error).not.toBeNull();
    expect((await a.db.from("invoices").update({ state: "refunded" }).eq("id", id)).error).not.toBeNull();
    expect((await a.db.from("invoices")
      .insert({ client_id: clientA, amount: 1, due_on: day(0), state: "refunded" })).error).not.toBeNull();
    expect(await overview(a, id)).toMatchObject({ status: "partial" });
  });

  it("менеджер не передає клієнта, не змінює роль і не пише платежі напряму", async () => {
    const id = await makeInvoice(a, clientA);
    expect((await a.db.from("clients").update({ manager_id: b.id }).eq("id", clientA)).error).not.toBeNull();
    expect((await a.db.from("profiles").update({ role: "owner" }).eq("id", a.id)).error).not.toBeNull();
    expect((await a.db.from("payments")
      .insert({ invoice_id: id, amount: 1, paid_on: day(0), created_by: a.id })).error).not.toBeNull();
  });

  it("власник бачить усіх, оформлює повернення, після нього рахунок закрито", async () => {
    const id = await makeInvoice(b, clientB);
    const { data } = await owner.db.from("clients").select("id").in("id", [clientA, clientB]);
    expect(data).toHaveLength(2);
    expect((await owner.db.rpc("refund_invoice", { p_invoice: id, p_reason: "без оплат" })).error).not.toBeNull();
    await pay(b, id, 4000);
    expect((await owner.db.rpc("refund_invoice", { p_invoice: id, p_reason: " " })).error).not.toBeNull();
    expect((await owner.db.rpc("refund_invoice", { p_invoice: id, p_reason: "Скасовано" })).error).toBeNull();
    expect(await overview(b, id)).toMatchObject({ status: "refunded", balance: 0, days_overdue: 0 });
    expect((await pay(b, id, 1)).error).not.toBeNull();
    expect((await b.db.from("invoices").update({ amount: 1 }).eq("id", id).select("id")).data).toEqual([]);
  });

  it("власник передає клієнта, і доступ переходить разом із ним", async () => {
    const client = await makeClient(a);
    expect((await owner.db.from("clients").update({ manager_id: b.id }).eq("id", client)).error).toBeNull();
    expect((await a.db.from("clients").select("id").eq("id", client)).data).toEqual([]);
    expect((await b.db.from("clients").select("id").eq("id", client)).data).toHaveLength(1);
    await admin.from("clients").delete().eq("id", client);
  });

  it("без входу даних немає, реєстрація закрита", async () => {
    for (const table of ["profiles", "clients", "invoices", "payments", "invoice_overview"]) {
      expect((await anon.from(table).select("*")).error, table).not.toBeNull();
    }
    expect((await anon.rpc("add_payment", { p_invoice: randomUUID(), p_amount: 1, p_paid_on: day(0) })).error).not.toBeNull();
    const signup = await createClient(url, publishable, options)
      .auth.signUp({ email: `x-${randomUUID()}@example.com`, password: randomUUID() });
    expect(signup.error).not.toBeNull();
  });
});
