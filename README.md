# TokTik Panel

Canlı yayınlardaki sandıkları listeleyen web paneli. Listedeki **QR** düğmesine basıp
kodu telefonunla okutarak yayına geçebilirsin.

## GitHub Codespaces ile çalıştırma

1. (İsteğe bağlı) GitHub → Settings → Codespaces → Secrets bölümüne `TIKTOK_SESSIONID` ekle
   ve bu depoya erişim ver.
2. Depo sayfasında **Code → Codespaces → Create codespace** de.
3. Kurulum bitince sunucu kendiliğinden başlar ve panel yeni sekmede açılır.
   Açılmazsa **Ports** sekmesinden 3000 portunu aç.

Port **Private** kalsın: panele yalnızca senin GitHub hesabın erişebilir.
QR kod doğrudan tiktok.com'a gittiği için telefonun panele erişmesi gerekmez.

Codespace boşta kalınca durur ve tarama da durur. Ücretsiz kota sınırlıdır.

## Sürekli çalışan ücretsiz sunucu

[deploy/ORACLE.md](deploy/ORACLE.md) adımlarını izle.

## Web sayfası (GitHub Pages)

https://cehennemgibiyim.github.io/TreasureBox/

GitHub Pages yalnızca arayüzü yayınlar. Tarama için aynı bilgisayarda `baslat.bat`
açık olmalı. Tarayıcı yerel ağ izni sorarsa izin ver.

Siteyi **herkese açmak** (uzaktan erişim) için: [deploy/TAILSCALE.md](deploy/TAILSCALE.md).

## Çoklu hesap kasası

Birden fazla kendi TikTok hesabınla, farklı bölgelerden daha fazla yayın bulmak için:
hesaplar `hesaplar.vault` dosyasında AES-256-GCM ile şifrelenir; anahtar kasa
şifresinden türetilir, şifre hiçbir dosyaya yazılmaz ve dosya git'e girmez.

```bash
node vault.js ekle --bolge US --etiket amerika   # hesap ekle (şifre sorar)
node vault.js liste                               # hesapları maskeleyerek göster
node vault.js sil 2                               # 2. hesabı sil
```

- Her hesabın `--bolge` değeri feed isteğinde sırayla denenir; sandık istekleri
  hesaplar arasında sırayla gider.
- Kasa varsa panel açılışta kasa şifresini sorar (`VAULT_SIFRE` ortam değişkeni
  ile sormadan da verilebilir). Sunucu/otomasyonda `VAULT_SIFRE` zorunludur.
- Kasa yoksa eski yöntem sürer: `sessionid.txt` tek hesap.

## sessionid

`sessionid.txt` dosyasından okunur ve depoda tutulur. Değiştirmek için dosyanın içine yeni
değeri yaz; dosya yoksa `baslat.bat` sorar. **Depo herkese açık olduğu için bu değeri gören
biri hesabı kullanabilir.** Sandık bulunamazsa paneldeki hata mesajına bak.

## Windows'ta tek tıkla

Python ve Node.js kurulu olmalı. `baslat.bat` dosyasına çift tıkla: paketleri kurar,
sunucuyu başlatır ve paneli tarayıcıda açar. Panel beklenmedik şekilde durursa
10 saniye içinde kendiliğinden yeniden başlar.

## Otomatik başlatma (bilgisayar açıkken 7/24)

`otomatik-kur.bat` dosyasına çift tıkla. Yaptığı tek seferlik iki iş:

1. Windows Başlangıç klasörüne kısayol ekler → bilgisayar açılınca panel
   kendiliğinden başlar (minimize).
2. İstersen kasa şifresini bir kez sorar ve `VAULT_SIFRE` ortam değişkenine
   kaydeder → açılışta şifre sormaz.

Herkese açık site için `deploy/TAILSCALE.md` adımları da bir kez uygulanır;
`tailscale funnel --bg` yeniden başlatmalarda kalıcıdır. Bundan sonrası otomatik:
bilgisayar açık olduğu sürece tarama sürekli çalışır ve GitHub Pages canlı
listeyi yayınlar.

Bilgisayar kapalıysa tarama ve site durur. Windows'un kendiliğinden giriş
yapmasını istersen `netplwiz` ile otomatik oturum açmayı seçebilirsin
(bu, cihaz kilidini de kaldırır; karar sana ait).

## Yerelde çalıştırma

Linux'ta glibc 2.38 veya üstü gerekir (örneğin Ubuntu 24.04).

```bash
npm ci
pip install -r requirements.txt
npm start   # http://localhost:3000
```

## Uyarılar

- `sessionid` depoda açıkça durduğu sürece risk altındadır. Şüpheli bir durumda
  o hesapta tüm cihazlardan çıkış yap ve şifreni değiştir.
- Tarayıcı resmi olmayan TikTok istekleri kullanır. Bu, kullanım şartlarına aykırı olabilir
  ve hesabın kısıtlanmasına yol açabilir.
