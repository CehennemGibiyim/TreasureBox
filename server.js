// server.js
// Node.js sunucusu: scanner.js'i çalıştırır (tarama Node'da; sadece imzalama
// signer.py üzerinden Python'da) ve modern web panelini sunar. Güncel durumu
// her saniye SSE (Server-Sent Events) ile tarayıcıya iter.

import express from "express";
import path from "node:path";
import crypto from "node:crypto";
import fs from "node:fs";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startScanner, getState, getLastRaw, getLastFeed } from "./scanner.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Çalışan sürüm: panelde ve /api/state'te görünsün (güncel mi diye bakmak için).
// DİKKAT: Klasörün kendi .git'i yoksa git, üst klasörlerde BASKA bir depo
// bulabilir (örn. ev klasöründeki başka proje) — o sürümü yazma, "zip" yaz.
let SURUM = "bilinmiyor";
try {
  const top = execSync("git rev-parse --show-toplevel", { cwd: __dirname, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  SURUM = path.resolve(top) === __dirname
    ? execSync("git rev-parse --short HEAD", { cwd: __dirname, stdio: ["ignore", "pipe", "ignore"] }).toString().trim()
    : "zip (bu klasorun kendi git deposu yok)";
} catch {
  SURUM = "zip (git yok)";
}

// Tarama başlatılamazsa sunucu ÇÖKMEMEYE; hata panelde görünmeye devam etsin.
let baslatmaHatasi = null;
function durum() {
  return { version: SURUM, baslatmaHatasi, ...getState() };
}

// Çökme koruması: beklenmeyen bir hata paneli öldürmesin; konsola ve
// panel-hata.log dosyasına yazılsın (sonra bakmak/sormak için).
function yazHata(kaynak, err) {
  const satir = `[${new Date().toISOString()}] ${kaynak}: ${err && err.stack ? err.stack : String(err)}\n`;
  console.error("[panel]", satir.trim());
  try { fs.appendFileSync(path.join(__dirname, "panel-hata.log"), satir); } catch {}
}
process.on("uncaughtException", (err) => yazHata("uncaughtException", err));
process.on("unhandledRejection", (err) => yazHata("unhandledRejection", err));
const PORT = process.env.PORT || 3000;

const app = express();

// ── SSE istemcileri ─────────────────────────────────────────
const clients = new Set();

function tick() {
  let data;
  try {
    data = `data: ${JSON.stringify(durum())}\n\n`;
  } catch (err) {
    // Durum hazırlanamazsa sessizce 500/çökme olmasın; konsola yazılsın.
    console.error("[panel] durum hazırlanamadı:", err);
    return;
  }
  for (const res of clients) { try { res.write(data); } catch {} }
}

// ── Rotalar ─────────────────────────────────────────────────
// Sunucuda PANEL_PASSWORD tanımlıysa her sayfa şifre ister (kullanıcı adı önemsiz).
const PASSWORD = process.env.PANEL_PASSWORD || "";
if (PASSWORD) {
  app.set("trust proxy", "loopback"); // gerçek IP, aynı makinedeki Caddy'den gelir
  const digest = (v) => crypto.createHash("sha256").update(v).digest();
  const failures = new Map(); // ip -> { count, until }
  app.use((req, res, next) => {
    const now = Date.now();
    let fail = failures.get(req.ip);
    if (fail && fail.until < now) { failures.delete(req.ip); fail = undefined; }
    if (fail && fail.count >= 10) return res.status(429).send("Çok fazla hatalı deneme. 10 dakika sonra tekrar dene.");

    const [type, value] = (req.headers.authorization || "").split(" ");
    if (type === "Basic" && value) {
      const decoded = Buffer.from(value, "base64").toString("utf8");
      const given = decoded.slice(decoded.indexOf(":") + 1);
      if (crypto.timingSafeEqual(digest(given), digest(PASSWORD))) return next();
      failures.set(req.ip, { count: (fail?.count || 0) + 1, until: now + 10 * 60 * 1000 });
    }
    res.set("WWW-Authenticate", 'Basic realm="TokTik Panel", charset="UTF-8"').status(401).send("Şifre gerekli.");
  });
}

// GitHub Pages'teki panel, bu bilgisayarda çalışan tarayıcıdan veri okuyabilsin.
const PAGES_ORIGIN = "https://cehennemgibiyim.github.io";
app.use("/api", (req, res, next) => {
  if (req.headers.origin === PAGES_ORIGIN) res.setHeader("Access-Control-Allow-Origin", PAGES_ORIGIN);
  next();
});

app.use(express.static(path.join(__dirname, "public")));

// Anlık durum (sayfa ilk yüklendiğinde)
app.get("/api/state", (_req, res) => {
  try {
    res.json(durum());
  } catch (err) {
    console.error("[panel] /api/state hatası:", err);
    res.status(500).json({ error: String((err && err.message) || err) });
  }
});

// Ham feed + envelope yanıtı (sorun giderme): TikTok'un gerçekte ne
// döndüğünü görmek için son cevapları olduğu gibi döndürür.
app.get("/api/ham", (_req, res) => {
  const feed = getLastFeed();
  res.json({ ...getLastRaw(), feed_at: feed.at, feed_body: feed.body });
});

// Canlı akış (SSE)
app.get("/api/stream", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write("retry: 2000\n\n");
  try { res.write(`data: ${JSON.stringify(durum())}\n\n`); } catch (err) { console.error("[panel] /api/stream hatası:", err); }

  clients.add(res);
  req.on("close", () => clients.delete(res));
});

app.listen({ port: PORT, host: process.env.HOST }, () => {
  console.log(`\n  🎁  TokTik Panel → http://localhost:${PORT}\n`);
  startScanner().catch((err) => {
    // Çökmek yerine hata saklanır: panelde "Tarama başlatılamadı" olarak görünür.
    baslatmaHatasi = err.message;
    console.error(`[server] Tarama başlatılamadı: ${err.message}`);
  });
  setInterval(tick, 1000); // her saniye tüm istemcilere durum gönder
});
