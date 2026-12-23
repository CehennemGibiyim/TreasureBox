// server.js
// Node.js sunucusu: scanner.js'i çalıştırır (tarama Node'da; sadece imzalama
// signer.py üzerinden Python'da) ve modern web panelini sunar. Güncel durumu
// her saniye SSE (Server-Sent Events) ile tarayıcıya iter.

import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startScanner, getState } from "./scanner.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

const app = express();

// ── SSE istemcileri ─────────────────────────────────────────
const clients = new Set();

function tick() {
  const state = getState();
  const data = `data: ${JSON.stringify(state)}\n\n`;
  for (const res of clients) res.write(data);
}

// ── Rotalar ─────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, "public")));

// QR kod kütüphanesi (CDN'e bağımlı kalmadan node_modules'tan)
app.get("/vendor/qrcode.js", (_req, res) => {
  res.sendFile(path.join(__dirname, "node_modules", "qrcode-generator", "qrcode.js"));
});

// Anlık durum (sayfa ilk yüklendiğinde)
app.get("/api/state", (_req, res) => {
  res.json(getState());
});

// Canlı akış (SSE)
app.get("/api/stream", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write("retry: 2000\n\n");
  res.write(`data: ${JSON.stringify(getState())}\n\n`);

  clients.add(res);
  req.on("close", () => clients.delete(res));
});

app.listen(PORT, () => {
  console.log(`\n  🎁  TokTik Panel → http://localhost:${PORT}\n`);
  startScanner();
  setInterval(tick, 1000); // her saniye tüm istemcilere durum gönder
});
