// Every order sent through the app is saved as one JSON file in a private Vercel Blob store
// (orders/YYYY-MM/<timestamp>_<id>.json). Used by the weekly recap email.
import { get, list, put } from "@vercel/blob";

export interface OrderRecord {
  createdAt: string; // ISO UTC
  company: string;
  name: string;
  postalCode: string;
  city: string;
  subtotal: number; // net, products only (after discount, without shipping)
  shipping: number;
  total: number;
  internal?: boolean; // ordered with an LPG email address (colleagues)
  source: "app" | "resend-backfill";
}

/** `id` makes the file name stable, so that importing the same order twice overwrites it */
export async function saveOrder(order: OrderRecord, id = Math.random().toString(36).slice(2, 10)): Promise<void> {
  const stamp = order.createdAt.slice(0, 19).replace(/:/g, "-");
  await put(`orders/${order.createdAt.slice(0, 7)}/${stamp}Z_${id}.json`, JSON.stringify(order, null, 2), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

// "orders/2026-12/2026-12-01T17-06-37Z_xxxx.json" → Date
function fileDate(path: string): Date | null {
  const m = path.match(/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z_/);
  return m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`) : null;
}

/** Orders with from <= createdAt < to */
export async function listOrders(from: Date, to: Date): Promise<OrderRecord[]> {
  const paths: string[] = [];
  const cur = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  while (cur < to) {
    const prefix = `orders/${cur.toISOString().slice(0, 7)}/`;
    let cursor: string | undefined;
    do {
      const page = await list({ prefix, cursor });
      for (const b of page.blobs) {
        const d = fileDate(b.pathname);
        if (d && d >= from && d < to) paths.push(b.pathname);
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  const orders = await Promise.all(
    paths.map(async (path) => {
      const file = await get(path, { access: "private", useCache: false });
      if (!file?.stream) throw new Error(`Order file not readable: ${path}`);
      return (await new Response(file.stream).json()) as OrderRecord;
    })
  );
  return orders.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
