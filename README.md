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

## sessionid

`sessionid.txt` dosyasından okunur ve depoda tutulur. Değiştirmek için dosyanın içine yeni
değeri yaz; dosya yoksa `baslat.bat` sorar. **Depo herkese açık olduğu için bu değeri gören
biri hesabı kullanabilir.** Sandık bulunamazsa paneldeki hata mesajına bak.

## Windows'ta tek tıkla

Python ve Node.js kurulu olmalı. `baslat.bat` dosyasına çift tıkla: paketleri kurar,
sunucuyu başlatır ve paneli tarayıcıda açar.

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
