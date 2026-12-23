# Panelin ücretsiz sunucuda sürekli çalışması (Oracle Cloud Always Free)

Bilgisayarına hiçbir şey indirmezsin. İşlemlerin hepsi tarayıcıdan yapılır.

## 1. Hesap aç
https://www.oracle.com/cloud/free/ adresinden kaydol. Telefon numarası ve kredi kartı
(ya da kredi kartı gibi çalışan banka kartı) ister. Sanal ve ön ödemeli kartlar kabul
edilmez. Ücretli hesaba yükseltmediğin sürece ücret alınmaz. "Home region" sonradan
değiştirilemez.

## 2. Sunucu oluştur
Menü → Compute → Instances → **Create instance**

- **Image:** Canonical Ubuntu **24.04**
- **Shape:** Ampere → `VM.Standard.A1.Flex`, 1 OCPU, 6 GB (*Always Free-eligible* etiketi olmalı)
- **Networking:** yeni VCN ve **public** subnet, **Assign a public IPv4 address** açık
- **SSH keys:** "Generate a key pair" seç ve özel anahtarı sakla
- **Advanced options → Initialization script (cloud-init):** "Paste cloud-init script"
  seçip aşağıdakini yapıştır. Yalnızca şifreyi değiştir (en az 10 karakter; harf, rakam, `. _ -`).

```bash
#!/bin/bash
export PANEL_SIFRE='BURAYA-SIFRENI-YAZ'
curl -fsSL https://raw.githubusercontent.com/CehennemGibiyim/TreasureBox/main/deploy/kurulum.sh | bash
```

"Out of host capacity" hatası alırsan o an ücretsiz yer yoktur; daha sonra tekrar dene.

## 3. Portları aç
Instance sayfası → Subnet → Security List → **Add Ingress Rules**:
Source CIDR `0.0.0.0/0`, IP Protocol TCP, Destination Port Range `80,443`.

## 4. Panele gir
Instance sayfasındaki **Public IP** adresindeki noktaları tireye çevir:
`12.34.56.78` → `https://12-34-56-78.sslip.io`

Kurulumun bitmesi için birkaç dakika bekle. Kullanıcı adına istediğini, şifreye
`PANEL_SIFRE` değerini yaz. Adresi telefonuna ve bilgisayarına yer imi yap.

## Sorun olursa
SSH ile (ya da Oracle Cloud Shell'den) bağlanıp:

```bash
sudo tail -n 50 /var/log/toktik-kurulum.log   # kurulum
sudo journalctl -u toktik -n 50               # panel
```

## Bilmen gerekenler
- Oracle, 7 gün boyunca işlemci, ağ ve bellek kullanımı %20'nin altında kalan ücretsiz
  sunucuları geri alabilir. Bu panel az kaynak kullandığı için bu risk vardır.
- TikTok veri merkezi adreslerini engelleyebilir. Paneldeki "Son hata" satırına bak.
- `main` dalındaki değişiklikler sunucuya en geç yaklaşık 10 dakikada gelir.
