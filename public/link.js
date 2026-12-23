// Yayın bağlantıları (panel ve telefondaki git.html ortak kullanır).
const PAGES_URL = "https://cehennemgibiyim.github.io/TreasureBox/";

// Tailscale Funnel adresi: GitHub Pages bu adresten okur.
// Boş bırakılırsa localhost:3000 denenir. Kurulum: deploy/TAILSCALE.md
const API_URL = "https://mustafa.tail588125.ts.net/";

const webLink = (user) => `https://www.tiktok.com/@${encodeURIComponent(user)}/live`;

// TikTok uygulamasını doğrudan yayında açan bağlantı
function appLink(user, roomId, userId) {
  const p = new URLSearchParams({
    page_name: "reflow_live",
    params_url: webLink(user),
    refer: "web",
    room_id: roomId || "",
    is_direct_open_app: "1",
    from: "share",
    gd_label: "click_wap_live_reflow_all",
    anchor_id: userId || "",
    live_uniqueid: user || "",
    enter_method: "share",
    enter_from_merge: "share",
  });
  return "snssdk1233://live?" + p.toString();
}

// QR'ın içine yazılan kısa adres: kod seyrek kalır, kolay okunur.
// ?v= : tarayıcı önbelleğini kırmak için (eski git.html sürümü açılmasın).
function phoneLink(user, roomId, userId) {
  return PAGES_URL + "git.html?v=3&" + new URLSearchParams({ u: user, r: roomId || "", a: userId || "" });
}
