# Siteyi herkese açmak: Tailscale Funnel (ücretsiz)

GitHub Pages'teki panel veriyi sizin bilgisayarınızdan okur. Bu adresin
**herkes tarafından** açılabilmesi için Tailscale Funnel kullanılır: tek bir
`https://...ts.net` adresi, ücretsiz Personal planda, süresiz.

Kurulum bir kez yapılır; sonra `baslat.bat` açık olduğu sürece site çalışır.

## 1. Tailscale'i kurun (Windows)

1. https://tailscale.com/download adresinden Windows istemcisini indirip kurun.
2. Ücretsiz Personal hesabıyla giriş yapın (GitHub/Google hesabıyla olur).

## 2. Yönetim panelinde iki ayar açın (tarayıcıda)

https://login.tailscale.com/admin adresinden:

1. **DNS** → MagicDNS **açık** olmalı.
2. **DNS** → HTTPS Certificates **açık** olmalı.
3. **Access Controls** → mevcut JSON'un en altına, kapanış parantezinden önce
   şu bloğu ekleyin (JSON bozulmasın):

```json
    "nodeAttrs": [
      { "target": ["autogroup:member"], "attr": ["funnel"] }
    ]
```

## 3. Funnel'ı başlatın (komut istemi)

```bat
cd /d C:\yol\TreasureBox
tailscale funnel --bg 3000
```

**Bunu bir kez yapman yeterlidir.** `--bg` ile funnel arka planda çalışır ve
bilgisayar yeniden başlayınca kendiliğinden devam eder; komut penceresini
kapatmak funnel'ı durdurmaz. Repo kökündeki `funnel-baslat.bat` da aynı işi
yapar. Yalnızca `tailscale funnel --bg 3000 off` kapatır. Tailscale hesabı ve
giriş kalıcıdır; her açılışta yeniden giriş gerekmez.

Şuna benzer bir çıktı görürsünüz:

```
Available on the internet: https://bilgisayar-adim.xxx.ts.net
```

`--bg` ile arka planda kalır ve bilgisayar yeniden başlayınca kendiliğinden devam eder.

## 4. Adresi panele yazın

`public/link.js` içindeki satırı düzenleyin:

```js
const API_URL = "https://bilgisayar-adim.xxx.ts.net/";
```

Değişikliği GitHub'da `main` dalına gönderin; site bir iki dakikada güncellenir.
Sonrası otomatiktir: Pages'teki ziyaretçi listeyi, süreleri ve QR kodlarını
doğrudan sizin makinenizden okur.

## 5. Doğrulama

Siteyi **telefonun mobil verisiyle** (Wi-Fi değil) açın:
https://cehennemgibiyim.github.io/TreasureBox/

Canlı liste geliyorsa herkes erişebilir demektir. Kendi bilgisayarınızdan
denediğinizde funnel kullanılmaz; sonuç yanıltıcı olur.

## Kurallar ve notlar

- Bu modda `PANEL_PASSWORD` **kullanmayın**; şifre olursa ziyaretçi de giremez.
- Funnel adresi herkese açıktır: sandık listesi ve istatistikler görünür.
  **sessionid'ler hiçbir yere gönderilmez** — durum paketinde yalnızca sayı,
  sandık ve izleme listesi vardır.
- Bilgisayar kapalıysa site boş kalır; adres değişmez, yeniden kurmak gerekmez.
- Durdurmak için: `tailscale funnel --bg 3000 off`
- Adresi kimseye vermek zorunda değilsiniz; bilen herkes açar.
