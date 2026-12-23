// vault.js — Çoklu hesap kasası
//
// TikTok sessionid'lerini AES-256-GCM ile şifreleyip hesaplar.vault dosyasında
// saklar. Anahtar, kasa şifresinden scrypt ile türetilir; şifre hiçbir dosyaya
// yazılmaz. Dosya git'e girmez (.gitignore).
//
//   node vault.js ekle [--bolge TR] [--etiket ad]
//   node vault.js liste
//   node vault.js sil <no>
//
// Şifre sorulur; --sifre seçeneği veya VAULT_SIFRE ortam değişkeni ile
// verilebilir (betik/otomasyon için).

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VAULT_FILE = path.join(__dirname, "hesaplar.vault");

function deriveKey(pass, salt) {
  return crypto.scryptSync(String(pass), salt, 32);
}

// hesap: { sessionid, region, label }
export function encryptVault(list, pass) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveKey(pass, salt), iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(list), "utf8"), cipher.final()]);
  return JSON.stringify({
    v: 1,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ct: ct.toString("base64"),
  });
}

export function decryptVault(text, pass) {
  const o = JSON.parse(text);
  if (o.v !== 1) throw new Error("Bilinmeyen kasa sürümü");
  const decipher = crypto.createDecipheriv("aes-256-gcm", deriveKey(pass, Buffer.from(o.salt, "base64")), Buffer.from(o.iv, "base64"));
  decipher.setAuthTag(Buffer.from(o.tag, "base64"));
  const pt = Buffer.concat([decipher.update(Buffer.from(o.ct, "base64")), decipher.final()]);
  return JSON.parse(pt.toString("utf8"));
}

function normalizeSid(v) {
  return String(v || "").trim().replace(/^sessionid=/i, "").split(";")[0];
}

function maskSid(v) {
  const s = String(v || "");
  if (s.length <= 8) return "****";
  return `${s.slice(0, 4)}…${s.slice(-2)} (${s.length} karakter)`;
}

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (a) => { rl.close(); resolve(a); }));
}

function arg(name) {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : "";
}

function usage() {
  console.log([
    "Kullanım:",
    "  node vault.js ekle [--bolge TR] [--etiket ad]   yeni hesap ekle",
    "  node vault.js liste                             hesapları listele",
    "  node vault.js sil <no>                          hesabı sil",
    "",
    "Şifre sorulur; --sifre ya da VAULT_SIFRE ile de verilebilir.",
  ].join("\n"));
}

function loadList(pass) {
  if (!fs.existsSync(VAULT_FILE)) return [];
  return decryptVault(fs.readFileSync(VAULT_FILE, "utf8"), pass);
}

function saveList(list, pass) {
  fs.writeFileSync(VAULT_FILE, encryptVault(list, pass), { mode: 0o600 });
}

async function main() {
  const cmd = process.argv[2] || "";
  if (!["ekle", "liste", "sil"].includes(cmd)) { usage(); process.exit(1); }

  let pass = arg("sifre") || process.env.VAULT_SIFRE || "";
  if (!pass) {
    if (!process.stdin.isTTY) { console.error("Kasa şifresi gerekli (--sifre veya VAULT_SIFRE)."); process.exit(1); }
    pass = await ask("Kasa şifresi: ");
    if (cmd === "ekle") {
      const again = await ask("Kasa şifresi (tekrar): ");
      if (again !== pass) { console.error("Şifreler eşleşmedi."); process.exit(1); }
    }
  }

  let list;
  try {
    list = loadList(pass);
  } catch {
    console.error("Kasa şifresi yanlış veya hesaplar.vault bozuk.");
    process.exit(1);
  }

  if (cmd === "ekle") {
    let sid = arg("sid");
    if (!sid) {
      if (!process.stdin.isTTY) { console.error("sessionid gerekli (--sid)."); process.exit(1); }
      sid = await ask("sessionid: ");
    }
    sid = normalizeSid(sid);
    if (!sid) { console.error("sessionid boş."); process.exit(1); }
    const region = arg("bolge") || "TR";
    const label = arg("etiket") || "";
    if (list.some((a) => a.sessionid === sid)) { console.error("Bu hesap kasada zaten var."); process.exit(1); }
    list.push({ sessionid: sid, region, label });
    saveList(list, pass);
    console.log(`Eklendi: ${maskSid(sid)} · bölge ${region} · kasa: ${list.length} hesap`);
  } else if (cmd === "liste") {
    if (!list.length) { console.log("Kasa boş."); return; }
    list.forEach((a, i) => {
      console.log(`${String(i + 1).padStart(2)}. ${maskSid(a.sessionid)} · bölge ${a.region || "TR"}${a.label ? " · " + a.label : ""}`);
    });
    console.log(`Toplam ${list.length} hesap · dosya: ${VAULT_FILE}`);
  } else if (cmd === "sil") {
    const no = Number(process.argv[3]);
    if (!Number.isInteger(no) || no < 1 || no > list.length) { console.error("Geçerli bir hesap numarası verin (liste ile görün)."); process.exit(1); }
    const [gone] = list.splice(no - 1, 1);
    saveList(list, pass);
    console.log(`Silindi: ${maskSid(gone.sessionid)} · kasa: ${list.length} hesap`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
