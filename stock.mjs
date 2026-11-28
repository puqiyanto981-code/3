// API stok RANZ untuk Netlify (Functions v2 + Netlify Blobs).
// PIN diambil dari environment variable ADMIN_PIN (atur di Netlify > Site configuration > Environment variables).
import { getStore } from "@netlify/blobs";
import { createHash, timingSafeEqual, randomUUID } from "node:crypto";

export const config = { path: ["/api/stock", "/api/stock/auth", "/api/stock/save"] };

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

const fails = new Map(); // pembatas percobaan PIN (best effort per instance)
function pinOk(pin, ip) {
  const expected = process.env.ADMIN_PIN;
  if (!expected) return "nopin";
  const f = fails.get(ip) || { n: 0, until: 0 };
  if (Date.now() < f.until) return "locked";
  const a = createHash("sha256").update(String(pin || "")).digest();
  const b = createHash("sha256").update(String(expected)).digest();
  if (timingSafeEqual(a, b)) { fails.delete(ip); return true; }
  f.n++; if (f.n >= 5) { f.until = Date.now() + 60000; f.n = 0; }
  fails.set(ip, f); return false;
}
const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

export default async (req, context) => {
  const path = new URL(req.url).pathname.replace(/\/+$/, "");
  const store = getStore({ name: "ranz-stock", consistency: "strong" });

  if (path === "/api/stock" && req.method === "GET") {
    const data = (await store.get("stock", { type: "json" })) || { items: [], updatedAt: null };
    return json({ status: true, ...data });
  }

  if ((path === "/api/stock/auth" || path === "/api/stock/save") && req.method === "POST") {
    let b = {}; try { b = await req.json(); } catch {}
    const ip = context?.ip || req.headers.get("x-nf-client-connection-ip") || "unknown";
    const ok = pinOk(b.pin, ip);
    if (ok === "nopin") return json({ status: false, message: "ADMIN_PIN belum diatur di Netlify." }, 500);
    if (ok === "locked") return json({ status: false, message: "Terlalu banyak percobaan. Coba lagi 1 menit." }, 429);
    if (!ok) return json({ status: false, message: "PIN salah." }, 401);
    if (path === "/api/stock/auth") return json({ status: true });

    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 200).map((i) => ({
      id: clean(i.id, 40) || randomUUID().slice(0, 8),
      name: clean(i.name, 80),
      qty: Math.max(0, Math.min(9999999, parseInt(i.qty, 10) || 0)),
      note: clean(i.note, 200),
    })).filter((i) => i.name);
    const data = { items, updatedAt: new Date().toISOString() };
    await store.setJSON("stock", data);
    return json({ status: true, ...data });
  }
  return json({ status: false, message: "Not found" }, 404);
};
