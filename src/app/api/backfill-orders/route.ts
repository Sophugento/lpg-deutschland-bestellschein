// One-off import of past orders from the internal order emails kept by Resend (about 30 days).
// Protected by CRON_SECRET. Dry run unless ?save=1. ?before=<ISO date> = only older emails.
import { NextRequest, NextResponse } from "next/server";
import { OrderRecord, saveOrder } from "@/lib/orderStore";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

interface Mail { id: string; to: string[]; subject: string; created_at: string; html?: string }

const unesc = (s: string) => s.replace(/<[^>]+>/g, "").trim();
const num = (s: string) => parseFloat(s.replace(/[^\d,]/g, "").replace(",", "."));

async function resend<T>(path: string): Promise<T> {
  for (let i = 0; ; i++) {
    await new Promise((r) => setTimeout(r, 550)); // Resend rate limit
    const res = await fetch(`https://api.resend.com${path}`, {
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      cache: "no-store",
    });
    if (res.status === 429 && i < 5) continue;
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
    return (await res.json()) as T;
  }
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const save = req.nextUrl.searchParams.get("save") === "1";
  const before = new Date(req.nextUrl.searchParams.get("before") || Date.now());
  const orderEmail = process.env.ORDER_EMAIL || "customer.de@lpgdeutschland.com";
  try {
    const mails: Mail[] = [];
    let after = "";
    let scanned = 0;
    let oldest = "";
    for (;;) {
      const page = await resend<{ data: Mail[]; has_more: boolean }>(`/emails?limit=100${after ? `&after=${after}` : ""}`);
      scanned += page.data.length;
      mails.push(...page.data.filter((m) => m.subject.startsWith("Bestellung — ") && m.to.includes(orderEmail)));
      if (page.data.length) oldest = page.data[page.data.length - 1].created_at;
      if (!page.has_more || !page.data.length) break;
      after = page.data[page.data.length - 1].id;
    }
    const orders: OrderRecord[] = [];
    const ignored: string[] = [];
    const failed: string[] = [];
    for (const m of mails) {
      const createdAt = new Date(m.created_at.replace(" ", "T").replace(/\+00$/, "Z"));
      if (createdAt >= before) continue;
      const html = (await resend<Mail>(`/emails/${m.id}`)).html || "";
      const cell = (label: string) => {
        const x = html.match(new RegExp(`>${label}</td><td[^>]*>([\\s\\S]*?)</td>`));
        return x ? unesc(x[1]) : "";
      };
      const addr = cell("Adresse").match(/,\s*([A-Z-]*\s?\d{4,5})?\s*([^,]*)$/);
      const total = num(cell("Total"));
      const shipping = num(cell("Porto")) || 0;
      const order: OrderRecord = {
        createdAt: createdAt.toISOString(),
        company: cell("Firma / Studio"),
        name: cell("Name"),
        postalCode: (addr?.[1] || "").trim(),
        city: (addr?.[2] || "").trim(),
        subtotal: Math.round((total - shipping) * 100) / 100,
        shipping,
        total,
        source: "resend-backfill",
      };
      const notes = html.match(/Bemerkungen :<\/strong>([\s\S]*?)<\/p>/)?.[1] || "";
      if (!total || !order.name) { failed.push(m.subject); continue; }
      if (/test/i.test([order.company, order.name, order.city, notes].join(" "))) { ignored.push(m.subject); continue; }
      if (save) await saveOrder(order, m.id.slice(0, 8));
      orders.push(order);
    }
    return NextResponse.json({ save, scanned, oldest, count: orders.length, ignored, failed, orders });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
