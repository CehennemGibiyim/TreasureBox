// scanner.js
// TikTok sandık tarayıcının Node.js karşılığı.
// Tarama döngüsü, cursor yönetimi, oda ayıklama, feed + envelope istekleri ve
// durum yönetimi burada (Node).  Feed, curl-cffi-node ile Chrome TLS taklidi
// kullanır (Python curl_cffi'nin birebir karşılığı).  Python'da kalan TEK iş
// imzalamadır ("şifreleme"): signer.py, SignerPy ile x-argus/x-ladon/x-gorgon/
// x-khronos üretir.

import { spawn } from "node:child_process";
import readline from "node:readline";
import path from "node:path";
import fs from "node:fs";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { Session } from "curl-cffi-node";
import { decryptVault } from "./vault.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PYTHON = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");

// TikTok oturum çerezi TIKTOK_SESSIONID ortam değişkeninden
// (Codespaces secret) ya da sessionid.txt dosyasından okunur.
function readSessionId() {
  let value = process.env.TIKTOK_SESSIONID || "";
  if (!value) {
    try { value = fs.readFileSync(path.join(__dirname, "sessionid.txt"), "utf8"); } catch {}
  }
  return value.trim().replace(/^sessionid=/i, "").split(";")[0];
}

// ── Çoklu hesap kasası ──────────────────────────────────────
// hesaplar.vault: AES-256-GCM ile şifreli hesap listesi (vault.js). Anahtar
// kasa şifresinden scrypt ile türetilir, şifre hiçbir yere yazılmaz. Kasa
// yoksa tek hesap kullanılır: sessionid.txt ya da TIKTOK_SESSIONID.
const VAULT_FILE = path.join(__dirname, "hesaplar.vault");
let accounts = [];      // { sessionid, region, label }
let accountIdx = 0;

// Sandık istekleri hesaplar arasında sırayla gider.
function nextAccount() {
  if (!accounts.length) return "";
  const a = accounts[accountIdx % accounts.length];
  accountIdx += 1;
  return a.sessionid;
}

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (a) => { rl.close(); resolve(a); }));
}

async function loadAccounts() {
  let list = [];
  // Kanıtlanmış tek-hesap oturumu (sessionid.txt / TIKTOK_SESSIONID) ÖNCE:
  // QR öncesi sistemin çalışan oturumu her zaman öncelikli kullanılsın.
  const sid = readSessionId();
  if (sid) list.push({ sessionid: sid, region: "TR", label: "sessionid.txt" });
  const vaultVar = fs.existsSync(VAULT_FILE);
  if (vaultVar) {
    let pass = process.env.VAULT_SIFRE || "";
    if (!pass) {
      if (!process.stdin.isTTY) throw new Error("hesaplar.vault var ama kasa şifresi verilmedi (VAULT_SIFRE ortam değişkeni).");
      pass = await ask("Kasa şifresi: ");
    }
    let vaultList;
    try {
      vaultList = decryptVault(fs.readFileSync(VAULT_FILE, "utf8"), pass);
    } catch {
      throw new Error("Kasa şifresi yanlış veya hesaplar.vault bozuk.");
    }
    vaultList = vaultList
      .map((a) => ({
        sessionid: String(a.sessionid || "").trim().replace(/^sessionid=/i, "").split(";")[0],
        region: a.region || "TR",
        label: a.label || "",
      }))
      .filter((a) => a.sessionid && !list.some((x) => x.sessionid === a.sessionid));
    list.push(...vaultList);
    if (!list.length) throw new Error("Kasa boş.");
  }
  accounts = list;
}

// Odalar bu büyüklükte gruplar halinde paralel taranır (10'ar 10'ar).
const BATCH_SIZE = Number(process.env.BATCH_SIZE) || 10;

// Süresi biten sandığın odası, 30 dakika boyunca 1 dakikada bir yeniden kontrol
// edilir; yeni sandık çıkarsa tekrar listeye girer.
const WATCH_DURATION = Number(process.env.WATCH_DURATION) || 30 * 60; // sn
const WATCH_INTERVAL = Number(process.env.WATCH_INTERVAL) || 60;      // sn
// Zarfı olmayan odalar da periyodik yeniden kontrol edilir: yayın sırasında
// sonradan başlayan zarflar ancak böyle yakalanır (eski davranış: bir kez
// bakılıp hiç geri dönülmezdi).
// Tekrar kontrol aralığı ve hafıza: eski sistemin zarf trafiği çok daha
// düşüktü; webcast host'unda biriken istek feed'i de düşürüyor.
const RECHECK_SEC = Number(process.env.RECHECK_SEC) || 600;
const RECHECK_MAX_ROOMS = Number(process.env.RECHECK_MAX_ROOMS) || 150;
const ROOM_FORGET_SEC = 20 * 60; // feed'de 20 dk görünmeyen oda unutulur
// Feed arası bekleme. Varsayılan 0 = QR öncesi kanıtlanmış eski ritim
// (hızlı döngü, anında tekrar deneme). Bilerek yavaşlatmak istersen
// FEED_INTERVAL=15000 gibi bir değer ver.
const FEED_INTERVAL = Number(process.env.FEED_INTERVAL) || 0; // ms
// Feed hatasında bekleme: VARSAYILAN 0 = eski sistem gibi anında tekrar.
// (örn. FEED_HATA_BEKLEME=5000 ile sabit bekleme eklenebilir.)
const FEED_HATA_BEKLEME = Number(process.env.FEED_HATA_BEKLEME) || 0; // ms
// ORAN_KORUMA=1: oran sınırı korumaları açılsın (eski sistemde yoktu,
// varsayılan kapalı — kanıtlanmış davranış eski sistemin davranışıdır).
const ORAN_KORUMA = process.env.ORAN_KORUMA === "1";
// Oran sınırında ortak bekleme bitişi: feed ve zarf döngüleri birlikte durur.
let pauseUntil = 0;
// Test edilebilirlik: yerel simülasyon sunucusuna yönlendirilebilir.
const FEED_URL = process.env.FEED_URL || "https://webcast.tiktok.com/webcast/feed/";
const ENVELOPE_URL = process.env.ENVELOPE_URL || "https://webcast16-normal-c-alisg.tiktokv.com/webcast/envelope/list/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Paylaşılan durum ────────────────────────────────────────
const activeEnvelopes = new Map(); // envelope_id -> {...}
const watchedRooms = new Map();    // room_id -> { info, watchUntil, nextCheckAt }
const recentRooms = new Map();     // room_id -> { info, lastSeen, nextCheckAt }
const stats = {
  total_scanned: 0,
  total_feeds: 0,
  rooms_found: 0,
  envelopes_found: 0,
  last_scan_time: null,
  errors: 0,
  current_cursor: 0,
  last_error: "",
  // Son feed cevabının teşhisi: durum kodu, boyut ve ilk karakterler.
  // Boş yanıt geliyorsa içerik buradan görülür (/api/state).
  feed_last: null,
};

// Aynı hatayı terminale dakikada en fazla bir kez yaz; panelde de göster.
const loggedAt = new Map();
function reportError(message) {
  stats.errors += 1;
  stats.last_error = message;
  if (Date.now() - (loggedAt.get(message) || 0) > 60000) {
    loggedAt.set(message, Date.now());
    console.error(`[scanner] HATA: ${message}`);
  }
}
let signerAlive = false;

function hasActiveEnvelopeForRoom(rid) {
  for (const e of activeEnvelopes.values()) if (e.room_id === rid) return true;
  return false;
}

// ── Bekleyen sandıklar: süresi dolup hâlâ toplanmamış olanlar ──
// Süresi dolan sandık TikTok'ta hâlâ listeleniyorsa toplanmamış sayılır ve
// "Bekleyen Sandıklar"da tutulur. Odanın listesinden art arda kaybolursa
// toplanmış (ya da kapanmış) kabul edilir ve düşer.
const PENDING_FILE = path.join(__dirname, "bekleyen.json");
const PENDING_CHECK_SEC = 15;         // bekleyenleri kontrol aralığı
const PENDING_MISS_LIMIT = 2;         // art arda kaybolma sayısı (düşmek için)
const PENDING_MAX_AGE_SEC = 3 * 3600; // güvenlik sınırı: bu kadar sonra düşer
const pendingEnvelopes = new Map();   // envelope_id -> {..., pending_since, checked_at, missing}
let pendingDirty = false;

// Tanılama: görülen TikTok tür kodları (env_type) ve kaç kez görüldükleri.
// Çanta kodunu bulmak için panelde gösterilir.
const seenTypes = new Map(); // code -> { code, count, kind, keys, last_seen }
function noteType(env) {
  const raw = env.env_type ?? env.business_type ?? env.envelope_type ?? null;
  const code = raw == null ? "(yok)" : String(raw);
  const cur = seenTypes.get(code) || { code, count: 0, kind: "", keys: [], last_seen: 0 };
  cur.count += 1;
  cur.kind = classifyKind(env);
  cur.last_seen = Date.now() / 1000;
  if (!cur.keys.length) cur.keys = Object.keys(env).slice(0, 30);
  seenTypes.set(code, cur);
}

function readPendingFile(file) {
  const arr = JSON.parse(fs.readFileSync(file, "utf8"));
  return Array.isArray(arr) ? arr : null;
}
function loadPending() {
  // Önce ana dosya, bozuksa yedek (.bak). Yedekten yüklendiyse hemen yeniden yazılır.
  for (const [file, fromBackup] of [[PENDING_FILE, false], [PENDING_FILE + ".bak", true]]) {
    try {
      const arr = readPendingFile(file);
      if (!arr) continue;
      for (const p of arr) if (p?.envelope_id) pendingEnvelopes.set(String(p.envelope_id), p);
      if (fromBackup && arr.length) pendingDirty = true;
      return;
    } catch { /* yok ya da bozuk: sıradakini dene */ }
  }
}
function savePending() {
  if (!pendingDirty) return;
  pendingDirty = false;
  try {
    // Yedek yalnızca geçerli bir ana dosyadan alınır (bozuk dosya yedeği ezmesin).
    try { if (readPendingFile(PENDING_FILE)) fs.copyFileSync(PENDING_FILE, PENDING_FILE + ".bak"); } catch { /* ilk yazım */ }
    const tmp = PENDING_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify([...pendingEnvelopes.values()], null, 2));
    fs.renameSync(tmp, PENDING_FILE);
  } catch (err) {
    console.error(`[scanner] bekleyen listesi kaydedilemedi: ${err.message}`);
  }
}
function findEnvelopeInList(parsed, eid) {
  const data = parsed?.data && typeof parsed.data === "object" ? parsed.data : {};
  for (const value of Object.values(data)) {
    const items = Array.isArray(value) ? value : value && typeof value === "object" ? [value] : [];
    for (const it of items) {
      if (it && typeof it === "object" && String(it.envelope_id ?? it.id ?? it.id_str ?? "") === eid) return it;
    }
  }
  return null;
}

export function getState() {
  const now = Date.now() / 1000;
  for (const [id, e] of activeEnvelopes) {
    if (e.unpack_at < now) {
      activeEnvelopes.delete(id);
      // Süresi doldu: toplanmamış olabilir, Bekleyen Sandıklar'a al (kontrol pendingLoop'ta).
      if (e.unpack_at > 0 && !pendingEnvelopes.has(id)) {
        pendingEnvelopes.set(id, { ...e, pending_since: e.unpack_at, checked_at: 0, missing: 0 });
        pendingDirty = true;
      }
      // Sandık süresi bitti: odayı 30 dk boyunca 1 dk'da bir izlemeye al.
      if (e.room_id && !hasActiveEnvelopeForRoom(e.room_id) && !watchedRooms.has(e.room_id)) {
        watchedRooms.set(e.room_id, {
          info: { room_id: e.room_id, username: e.username, avatar: e.avatar, sec_uid: e.sec_uid, user_id: e.user_id, viewer_count: e.viewer_count },
          watchUntil: now + WATCH_DURATION,
          nextCheckAt: now + WATCH_INTERVAL,
        });
        recentRooms.delete(e.room_id); // izleme kuyruğu devralıyor
      }
    }
  }
  return {
    now,
    stats: { ...stats },
    envelopes: [...activeEnvelopes.values()],
    pending: [...pendingEnvelopes.values()],
    typeCodes: [...seenTypes.values()],
    scannerAlive: signerAlive,
    hasSession: accounts.length > 0,
    accountCount: accounts.length,
    regions: [...new Set(accounts.map((a) => a.region))],
    watched: watchedRooms.size,
    rechecking: recentRooms.size,
  };
}

// ── Python imza daemon istemcisi (tek Python parçası) ───────
class Signer {
  constructor() {
    this.proc = null;
    this.rl = null;
    this.pending = new Map(); // id -> {resolve, reject}
    this.seq = 0;
    this.start();
  }

  start() {
    console.log(`[scanner] İmza daemon başlatılıyor: ${PYTHON} signer.py`);
    this.proc = spawn(PYTHON, ["signer.py"], {
      cwd: __dirname,
      env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" },
    });
    signerAlive = true;

    this.rl = readline.createInterface({ input: this.proc.stdout });
    this.rl.on("line", (line) => {
      line = line.trim();
      if (!line) return;
      let msg;
      try { msg = JSON.parse(line); } catch { console.log(`[signer:out] ${line}`); return; }
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.data);
      else p.reject(new Error(msg.error || "signer error"));
    });

    this.proc.stderr.on("data", (b) => process.stderr.write(`[signer:err] ${b}`));

    this.proc.on("exit", (code) => {
      console.error(`[scanner] İmza daemon kapandı (kod ${code}). Yeniden başlatılıyor...`);
      signerAlive = false;
      for (const p of this.pending.values()) p.reject(new Error("signer kapandı"));
      this.pending.clear();
      this.proc = null;
      setTimeout(() => this.start(), 2000);
    });

    this.proc.on("error", (err) => {
      console.error(`[scanner] Python başlatılamadı: ${err.message} — PYTHON env ile komutu ayarlayabilirsin.`);
    });
  }

  sign(params, version = 8404, timeoutMs = 15000) {
    if (!this.proc || !signerAlive) return Promise.reject(new Error("signer hazır değil"));
    const id = ++this.seq;
    const payload = JSON.stringify({ id, params, version }) + "\n";
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("signer zaman aşımı"));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.proc.stdin.write(payload);
    });
  }
}

// curl-cffi-node gövdeyi otomatik açmaz (impersonate, Accept-Encoding'i manuel
// başlık olarak koyar). Yanıtı content-encoding / sihirli bayt ile açıp metne çevir.
function decodeBody(res) {
  let buf = Buffer.isBuffer(res.content) ? res.content : Buffer.from(res.content ?? []);
  if (!buf.length) return "";

  const raw = res.rawHeaders || "";
  const m = /content-encoding:\s*([^\r\n]+)/i.exec(raw);
  const enc = (m ? m[1] : "").trim().toLowerCase();

  try {
    if (enc.includes("gzip") || (buf[0] === 0x1f && buf[1] === 0x8b)) return zlib.gunzipSync(buf).toString("utf8");
    if (enc.includes("br")) return zlib.brotliDecompressSync(buf).toString("utf8");
    if (enc.includes("zstd") || (buf[0] === 0x28 && buf[1] === 0xb5 && buf[2] === 0x2f && buf[3] === 0xfd)) {
      if (zlib.zstdDecompressSync) return zlib.zstdDecompressSync(buf).toString("utf8");
    }
    if (enc.includes("deflate")) return zlib.inflateSync(buf).toString("utf8");
  } catch {
    // açılamadıysa düz metin varsay
  }
  return buf.toString("utf8");
}

// ── Feed (curl-cffi-node ile TLS taklidi — Node tarafında) ──
async function getLiveFeed(session, cursor = 0, region = "TR") {
  const params = {
    aid: "1988", app_language: "fr-FR", app_name: "tiktok_web",
    browser_language: "tr-TR", browser_name: "Mozilla", browser_online: "true",
    browser_platform: "Win32",
    browser_version: "5.0%20%28Windows%20NT%2010.0%3B%20Win64%3B%20x64%29%20AppleWebKit%2F537.36%20%28KHTML%2C%20like%20Gecko%29%20Chrome%2F143.0.0.0%20Safari%2F537.36",
    channel: "tiktok_web", channel_id: "86", cookie_enabled: "false",
    cpu_number: "16", data_collection_enabled: "false", device_id: "7590331858333107768",
    device_platform: "web_pc", device_type: "web_h265", focus_state: "true",
    from_page: "", history_len: "10", is_fullscreen: "false",
    is_non_personalized: "0", is_page_visible: "true", os: "windows",
    priority_region: region, referer: "", region,
    req_from: "pc_web_suggested_host", screen_height: "1010", screen_width: "1795",
    tz_name: "Europe%2FIstanbul", user_is_login: "false", webcast_language: "tr-TR",
    count: "30", cursor: String(cursor),
  };
  const res = await session.get(FEED_URL, {
    params,
    headers: {
      "sec-ch-ua-platform": '"Windows"', "sec-ch-ua-mobile": "?0",
      "sec-ch-ua": '"Google Chrome";v="143", "Chromium";v="143", "Not A(Brand";v="24"',
      "origin": "https://www.tiktok.com", "sec-fetch-site": "same-site",
      "sec-fetch-mode": "cors", "sec-fetch-dest": "empty",
      "referer": "https://www.tiktok.com/", "accept-language": "tr-TR,tr;q=0.9",
    },
  });
  const body = decodeBody(res);
  lastFeedBody = body;
  lastFeedAt = Date.now();
  stats.feed_last = {
    at: lastFeedAt,
    status: res.status,
    bytes: body.length,
    snippet: body.slice(0, 200),
  };
  if (!body || body.trim()[0] !== "{") {
    // Boş / JSON olmayan gövde = oran sınırı (genelde 403)
    // Konsola gövdenin kendisi yazsın: sonraki ekran görüntüsü tam olarak
    // TikTok'un ne döndüğünü göstersin (boş mu, HTML mi, başka bir şey mi).
    const ilk = body ? body.replace(/\s+/g, " ").slice(0, 240) : "(gövde BOŞ)";
    console.error(`[scanner] feed gövdesi: HTTP ${res.status} · ${body.length} bayt · ${ilk}`);
    feedHataArtArda += 1;
    const err = new Error(`feed boş yanıt (HTTP ${res.status}, ${body.length} bayt) — muhtemelen oran sınırı`);
    err.rateLimited = true;
    throw err;
  }
  const parsed = JSON.parse(body);
  if (feedHataArtArda > 0) {
    console.error(`[scanner] feed normale döndü (önceki ${feedHataArtArda} hata)`);
    feedHataArtArda = 0;
  }
  // Teşhis: feed dönüyor ama oda yoksa da /api/state'ten görülsün.
  stats.feed_last.rooms = (parsed?.data ?? []).filter((i) => i?.type === 1).length;
  stats.feed_last.cursor = parsed?.cursor ?? parsed?.next_cursor ?? null;
  return parsed;
}

// ── Envelope isteği (Node fetch — Python'da da normal requests'ti) ──
async function getEnvelopeList(signer, roomId, sessionid) {
  const params = {
    room_id: String(roomId),
    device_platform: "android",
    os: "android",
    channel: "googleplay",
    aid: "1233",
    app_name: "musical_ly",
    version_code: "480303",
    version_name: "48.3.3",
    device_type: "SM-F946B",
    device_brand: "samsung",
    language: "tr",
    os_api: "34",
    os_version: "14",
    current_region: "TR",
    app_type: "normal",
    sys_region: "TR",
    mcc_mnc: "28603",
    timezone_name: "Europe/Istanbul",
    carrier_region_v2: "286",
    residence: "TR",
    app_language: "tr",
    carrier_region: "TR",
    timezone_offset: "10800",
    op_region: "TR",
    region: "TR",
    iid: "7722237655711614726",
    device_id: "7712957465935742484",
  };

  // İmzayı Python'dan al (aynı params üzerinde)
  const sig = await signer.sign(params, 8404);

  // Query string'i aynı sırada kur ki imza eşleşsin
  const qs = Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  const url = `${ENVELOPE_URL}?${qs}`;

  const res = await fetch(url, {
    headers: {
      "User-Agent": "com.zhiliaoapp.musically/2024803030 (Linux; U; Android 14; tr_TR; SM-F946B; Build/UP1A.231005.007; Cronet/TTNetVersion:61c46069 2026-11-11 QuicVersion:11b0c8c6 2026-10-27)",
      ...(sessionid && { Cookie: `sessionid=${sessionid}` }),
      "x-argus": sig["x-argus"],
      "x-ladon": sig["x-ladon"],
      "x-gorgon": sig["x-gorgon"],
      "x-khronos": sig["x-khronos"],
    },
  });
  if (!res.ok) {
    // 403/429 = oran sınırı: aynı hızla devam etmek yerine döngü beklesin.
    const err = new Error(`zarf isteği HTTP ${res.status}`);
    err.rateLimited = res.status === 403 || res.status === 429;
    throw err;
  }
  return res.json();
}

// ── Tür ayrımı: Sandık (kutu) / Ödül Çantası (zarf) / Çanta (goody bag) ──
// Sıra: (1) açık tür kodu/metni, (2) alan adları, (3) varsayılan = sandık.
// Not: Çanta kodları TikTok'ta doğrulanmadı; /api/ham çıktısıyla teyit edilmeli.
function classifyKind(env) {
  const raw = env.env_type ?? env.business_type ?? env.envelope_type ?? null;
  if (raw != null) {
    const s = String(raw).toLowerCase();
    if (/box|chest|kutu|sand|shell/.test(s)) return "sandik";
    if (/goody|bag|çanta|canta/.test(s)) return "canta";
    if (/ödül|odul|envelope|zarf|packet|mektup|letter|red/.test(s)) return "zarf";
    const n = Number(raw);
    if (n === 1 || n === 2 || n === 3 || n === 4 || n === 19) return "sandik"; // kutu ailesi
  }
  const keys = Object.keys(env);
  if (keys.some((k) => /goody|bag|çanta|canta/i.test(k))) return "canta";
  // Ödül Çantası sinyali: kazanan / katılım şartı / görev alanları taşıyan kayıt.
  if (keys.some((k) => /winner|kazanan|reward|condition|requirement|rule|task|görev|entry/i.test(k))) return "zarf";
  return "sandik";
}

// Ham envelope yanıtı (/api/ham): Ödül Çantası gibi yeni listelerin hangi
// alanda geldiğini görmek için saklanır.
let lastRaw = null;
let lastRawAt = null;
export function getLastRaw() { return { at: lastRawAt, raw: lastRaw }; }
// Ham feed gövdesi de saklanır: "boş yanıt" hatasında TikTok'un gerçekte
// ne döndüğünü (boş mu, HTML mi, JSON mu) görmek için (/api/ham).
let lastFeedBody = "";
let lastFeedAt = 0;
export function getLastFeed() {
  return { at: lastFeedAt, body: lastFeedBody.slice(0, 512 * 1024) };
}
let feedHataArtArda = 0; // art arda feed hata sayısı (normale dönüşü logla)

// Envelope yanıtını aktif listeye işle; bulunan kayıt sayısını döndür.
function ingestEnvelopes(parsed, info) {
  if (parsed?.status_code !== 0) {
    reportError(`sandık isteği reddedildi (status_code ${parsed?.status_code}: ${parsed?.data?.message || parsed?.data?.prompts || "açıklama yok"})`);
    return 0;
  }
  stats.last_error = "";
  const data = parsed?.data && typeof parsed.data === "object" ? parsed.data : {};

  const tryIngest = (env) => {
    if (!env || typeof env !== "object" || Array.isArray(env)) return false;
    const eid = String(env.envelope_id ?? env.id ?? env.id_str ?? "");
    if (!eid) return false;
    if (pendingEnvelopes.has(eid)) return false; // süresi dolmuş, bekleyende
    const unpackAt = env.unpack_at ?? env.open_at ?? env.open_time ?? env.unlock_at ?? null;
    const value = env.diamond_count ?? env.coins;
    const joined = env.people_count ?? env.winner_count ?? env.join_count;
    // Kayıt saymak için: açılış zamanı ya da (jeton + katılım) bilgisi gerekir.
    if (unpackAt == null && !(value != null && joined != null)) return false;

    if (!activeEnvelopes.has(eid)) {
      stats.envelopes_found += 1;
      noteType(env);
    }
    // Bildiğimiz alanları ayır, geri kalan TÜM alanları (katılım şartı vb.) sakla.
    // Tür kodu zaten ayrı alanta durur; extra'da tekrar etmesin.
    const {
      envelope_id: _e, id: _i, id_str: _s, diamond_count: _d, people_count: _p, unpack_at: _u,
      env_type: _t1, business_type: _t2, envelope_type: _t3,
      ...extra
    } = env;
    activeEnvelopes.set(eid, {
      envelope_id: eid,
      kind: classifyKind(env),
      env_type: env.env_type ?? env.business_type ?? env.envelope_type ?? null,
      extra,
      username: info.username,
      avatar: info.avatar,
      sec_uid: info.sec_uid,
      user_id: info.user_id,
      room_id: info.room_id,
      // Ödül Çantası'nda jeton `coins`, katılım `join_count` altında gelebilir.
      diamond_count: env.diamond_count ?? env.coins ?? 0,
      people_count: env.people_count ?? env.join_count ?? 0,
      // İzleyici sayısı: yeni bilgi varsa onu, yoksa önceki değeri koru
      viewer_count: info.viewer_count ?? activeEnvelopes.get(eid)?.viewer_count ?? 0,
      unpack_at: unpackAt ?? 0,
      raw: env, // ham TikTok kaydı (ham alan görünümü için)
    });
    return true;
  };

  // TikTok listeyi farklı alanlarda döndürebilir (envelope_infos, Ödül Çantası
  // listesi vb.): data içindeki TÜM dizileri ve tekil kayıt nesnelerini tara.
  let count = 0;
  for (const value of Object.values(data)) {
    if (Array.isArray(value)) {
      for (const item of value) if (tryIngest(item)) count += 1;
    } else if (value && typeof value === "object") {
      if (tryIngest(value)) count += 1;
    }
  }
  // /api/ham için: kayıtlı yanıtı sakla (boş yanıtlar öncekini ezmesin).
  if (count > 0) {
    lastRaw = parsed;
    lastRawAt = Date.now();
  }
  return count;
}

// ── Tarama döngüsü ──────────────────────────────────────────
function createSession() {
  // verify:false — curl-impersonate'in Windows build'i gömülü CA demeti ile gelmiyor
  // (curl hata 60). Feed herkese açık, salt-okunur olduğu için kabul edilebilir.
  return new Session({ impersonate: "chrome120", timeout: 20, verify: false });
}

async function scanLoop(signer) {
  let cursor = 0;
  let session = createSession();
  // Her hesabın bölge tercihi sırayla denenir (farklı bölgelerden yayın akışı).
  const regions = accounts.length ? [...new Set(accounts.map((a) => a.region))] : ["TR"];
  let regionIdx = 0;

  while (true) {
    try {
      const data = await getLiveFeed(session, cursor, regions[regionIdx++ % regions.length]);

      const rooms = [];
      for (const item of data?.data ?? []) {
        if (item?.type !== 1) continue;
        const room = item.data ?? {};
        const rid = room.id_str || (room.id != null ? String(room.id) : "");
        const owner = room.owner ?? {};
        if (!rid) continue;
        // Profil resmi (birkaç olası alan)
        const avatar =
          owner.avatar_thumb?.url_list?.[0] ||
          owner.avatar_medium?.url_list?.[0] ||
          owner.avatar_large?.url_list?.[0] ||
          "";
        rooms.push({
          rid,
          username: owner.display_id ?? "?",
          avatar,
          sec_uid: owner.sec_uid ?? "",
          user_id: owner.id_str || (owner.id != null ? String(owner.id) : ""),
          // Yayını o an izleyen kişi sayısı (feed'de farklı adlarla gelebilir)
          viewer_count: Number(room.user_count ?? room.stats?.user_count ?? room.viewer_count ?? 0) || 0,
        });
      }

      const nextCursor = data?.cursor ?? data?.next_cursor;
      if (!rooms.length || !nextCursor || nextCursor === cursor) cursor = 0;
      else cursor = nextCursor;

      stats.total_feeds += 1;
      stats.rooms_found += rooms.length;
      stats.last_scan_time = new Date().toLocaleTimeString("tr-TR");
      stats.current_cursor = cursor;

      // Odaları 10'ar 10'ar (paralel grup) tara
      for (let i = 0; i < rooms.length; i += BATCH_SIZE) {
        const batch = rooms.slice(i, i + BATCH_SIZE);
        let rateHits = 0;
        await Promise.all(batch.map(async ({ rid, username, avatar, sec_uid, user_id, viewer_count }) => {
          const info = { room_id: rid, username, avatar, sec_uid, user_id, viewer_count };
          const nowS = Date.now() / 1000;
          const prevR = recentRooms.get(rid);
          if (!prevR && recentRooms.size >= RECHECK_MAX_ROOMS) {
            // Hafıza dolu: en uzun süredir görülmeyen odayı düşür.
            let oldestK = null, oldestV = null;
            for (const [k, v] of recentRooms) if (!oldestV || v.lastSeen < oldestV.lastSeen) { oldestK = k; oldestV = v; }
            if (oldestK) recentRooms.delete(oldestK);
          }
          recentRooms.set(rid, { info, lastSeen: nowS, nextCheckAt: prevR ? prevR.nextCheckAt : nowS + RECHECK_SEC });
          try {
            const parsed = await getEnvelopeList(signer, rid, nextAccount());
            stats.total_scanned += 1;
            ingestEnvelopes(parsed, info);
          } catch (err) {
            reportError(`sandık isteği başarısız: ${err.message}`);
            if (err.rateLimited) rateHits += 1;
          }
        }));
        // Oran sınırı koruması (eski sistemde yoktu; ORAN_KORUMA=1 ile açılır).
        if (ORAN_KORUMA && rateHits >= 3) {
          console.error("[scanner] oran sınırı: 30 sn ortak bekleme");
          pauseUntil = Date.now() + 30000;
          await sleep(8000);
        }
      }
      // Feed arası bekleme (varsayılan 0 = eski sistemin kesintisiz ritmi).
      await sleep(FEED_INTERVAL);
    } catch (err) {
      reportError(`yayın listesi alınamadı: ${err.message}`);
      cursor = 0; // baştan başla
      // Eski sistem gibi beklemeden tekrar dene (FEED_HATA_BEKLEME=0 varsayılan).
      if (FEED_HATA_BEKLEME > 0) {
        pauseUntil = Date.now() + FEED_HATA_BEKLEME;
        await sleep(FEED_HATA_BEKLEME);
      }
      // Oran sınırında curl-cffi Session'ı takılı kalabiliyor (terminali
      // kapatmanın düzeltmesinin sebebi bu). Beklemeden Session'ı yenile.
      try { session.close?.(); } catch {}
      session = createSession();
      console.error("[scanner] session yenilendi · anında tekrar denenecek");
    }
  }
}

// ── İzleme döngüsü ──────────────────────────────────────────
// Süresi biten sandığın odasını WATCH_DURATION (30 dk) boyunca WATCH_INTERVAL
// (1 dk) aralıkla yeniden tarar. Yeni sandık çıkarsa aktif listeye geri girer
// ve izleme süresi tazelenir.
async function watchLoop(signer) {
  while (true) {
    // Feed oran sınırındaysa zarf istekleri de dursun: aynı IP/cihaz
    // itibarı paylaşıldığı için zarf trafiği sınırı temizlemeyi geciktirir.
    if (Date.now() < pauseUntil) { await sleep(2000); continue; }
    const now = Date.now() / 1000;
    const checkedThisTick = new Set();
    for (const [rid, w] of watchedRooms) {
      if (now > w.watchUntil) { watchedRooms.delete(rid); continue; }
      if (now < w.nextCheckAt) continue;
      w.nextCheckAt = now + WATCH_INTERVAL;
      checkedThisTick.add(rid);
      try {
        const parsed = await getEnvelopeList(signer, rid, nextAccount());
        stats.total_scanned += 1;
        const found = ingestEnvelopes(parsed, w.info);
        if (found) w.watchUntil = (Date.now() / 1000) + WATCH_DURATION;
      } catch (err) {
        reportError(`sandık isteği başarısız: ${err.message}`);
        if (ORAN_KORUMA && err.rateLimited) pauseUntil = Date.now() + 30000;
      }
    }
    // Zarfı olmayan ama yakın zamanda feed'de görülen odalar: süresi geleni
    // yeniden kontrol et (sonradan başlayan zarfları yakalamak için).
    for (const [rid, r] of recentRooms) {
      if (now > r.lastSeen + ROOM_FORGET_SEC) { recentRooms.delete(rid); continue; }
      if (now < r.nextCheckAt) continue;
      if (watchedRooms.has(rid) || hasActiveEnvelopeForRoom(rid) || checkedThisTick.has(rid)) continue;
      r.nextCheckAt = now + RECHECK_SEC;
      try {
        const parsed = await getEnvelopeList(signer, rid, nextAccount());
        stats.total_scanned += 1;
        ingestEnvelopes(parsed, r.info);
      } catch (err) {
        reportError(`sandık isteği başarısız: ${err.message}`);
        if (ORAN_KORUMA && err.rateLimited) pauseUntil = Date.now() + 30000;
      }
    }
    await sleep(5000); // izlenen odaları 5 sn'de bir gözden geçir (eski ritim)
  }
}

// Bekleyen sandıkları odaların envelope listesinden kontrol et.
async function pendingLoop(signer) {
  while (true) {
    await sleep(3000);
    if (Date.now() < pauseUntil) continue;
    const now = Date.now() / 1000;
    for (const [id, p] of pendingEnvelopes) {
      if (now - p.pending_since > PENDING_MAX_AGE_SEC) { pendingEnvelopes.delete(id); pendingDirty = true; }
    }
    // Oda başına bir istek
    const rooms = new Map();
    for (const p of pendingEnvelopes.values()) {
      if (!p.room_id || now - p.checked_at < PENDING_CHECK_SEC) continue;
      if (!rooms.has(p.room_id)) rooms.set(p.room_id, []);
      rooms.get(p.room_id).push(p);
    }
    for (const [rid, items] of rooms) {
      for (const p of items) p.checked_at = now;
      try {
        const parsed = await getEnvelopeList(signer, rid, nextAccount());
        stats.total_scanned += 1;
        if (parsed?.status_code !== 0) continue; // belirsiz yanıt: sayma
        for (const p of items) {
          const found = findEnvelopeInList(parsed, String(p.envelope_id));
          pendingDirty = true;
          if (found) {
            p.missing = 0;
            p.diamond_count = found.diamond_count ?? found.coins ?? p.diamond_count;
            p.people_count = found.people_count ?? found.join_count ?? p.people_count;
          } else {
            p.missing += 1;
            if (p.missing >= PENDING_MISS_LIMIT) {
              pendingEnvelopes.delete(String(p.envelope_id));
              console.log(`[scanner] bekleyen sandık listeden düştü (toplanmış/kapanmış): ${p.envelope_id}`);
            }
          }
        }
      } catch (err) {
        if (ORAN_KORUMA && err.rateLimited) pauseUntil = Date.now() + 30000;
      }
    }
    savePending();
  }
}

export async function startScanner() {
  try {
    await loadAccounts();
  } catch (err) {
    console.error(`[scanner] Kasa açılamadı: ${err.message}`);
    throw err;
  }
  if (!accounts.length) {
    console.warn("[scanner] UYARI: hesap yok. Sandıklar bulunamayabilir (hesaplar.vault ya da sessionid.txt).");
  } else {
    const regions = [...new Set(accounts.map((a) => a.region))];
    console.log(`[scanner] ${accounts.length} hesap yüklendi · bölgeler: ${regions.join(", ")}`);
  }
  loadPending();
  const signer = new Signer();
  scanLoop(signer);
  watchLoop(signer);
  pendingLoop(signer);
  return { getState };
}
