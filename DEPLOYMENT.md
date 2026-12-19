# VANTAGE: World PvP - Yayınlama Kontrol Listesi

## 0. Yayından ÖNCE tamamlanması gerekenler (engelleyici)
- [ ] IAP, Reklam ve Giriş servisleri üretim derlemesinde **"BEKLEMEDE"** (Revizyon 40): sahte test pencereleri pakete girmez, satın alma / Google-Apple girişi / ödüllü reklam düğmeleri "bu sürümde etkin değil" der. Mağaza hesapları açılınca gerçek sağlayıcılar (makbuz / SSV doğrulaması) bağlanmalı.
- [ ] Sunucu hesapları `server/data/accounts.json` dosyasında. Render gibi geçici disklerde **kalıcı disk** bağlayın
      (`VANTAGE_DATA_DIR`) veya `AccountStore`'u gerçek bir veritabanıyla değiştirin; aksi hâlde jeton / bayrak / LP sıfırlanır.
- [ ] Google / Apple girişi sunucuda doğrulanmıyor (şimdilik cihaz bazlı hesap). Geçici güvence olarak misafir **Kurtarma Kodu** var (Revizyon 48); gerçek giriş gelene kadar.
- [ ] Uygulama simgesi ve splash görselleri (`@capacitor/assets` ile üretilebilir).

## 1. Derleme ve Capacitor
```bash
npm install
cp .env.example .env.production        # VITE_SERVER_URL'i Render adresinizle değiştirin
npm run build                          # dist/ klasörünü üretir
npx cap add android                    # yalnızca ilk seferde
npx cap add ios                        # yalnızca ilk seferde (macOS + Xcode gerekir)
npx cap sync                           # dist/ ve eklentileri native projelere kopyalar
npx cap open android                   # Android Studio
npx cap open ios                       # Xcode
```
Web kodunu her değiştirdiğinizde: `npm run build && npx cap sync`.

### Yatay ekranı native tarafta kilitle (capacitor.config.json bunu yapamaz)
- Android: `android/app/src/main/AndroidManifest.xml` içindeki `<activity>` etiketine
  `android:screenOrientation="sensorLandscape"` ekleyin.
- iOS: `ios/App/App/Info.plist` içinde `UISupportedInterfaceOrientations` yalnızca
  `UIInterfaceOrientationLandscapeLeft` ve `UIInterfaceOrientationLandscapeRight` içersin
  (iPad için `~ipad` anahtarını da aynı yapın).

### Capacitor 8'e yükseltme (Android API 36) — Revizyon 48
Gereksinimler (resmi 8.0 göç rehberi): **Node 22+**, **JDK 21**, Android Studio **Otter 2025.2.1+** (AGP 8.13, Gradle 8.14.3), Xcode **26+**; Android `minSdk 24`, `compileSdk / targetSdk 36`; iOS dağıtım hedefi 15.0. Google Play yeni uygulamalar için hedef API'yi (Capacitor 8 = 36) zorunlu tutar.
```bash
node -v                                   # v22.x olmalı
npm install                               # package.json artık @capacitor/* ^8.0.0
npx cap migrate                           # CLI, native projeleri 8'e göre günceller (mevcut android/ ios/ varsa)
npm run build && npx cap sync
```
- `android/` ve `ios/` klasörleri henüz yoksa göç gerekmez: `npx cap add android` / `npx cap add ios` zaten 8 şablonunu üretir.
- **Bu ortamda doğrulanmadı:** `npm install` / `cap migrate` / Gradle / Xcode koşulmadı. Çıkan sürümleri ve `cap migrate` uyarılarını kontrol edin.
- `capacitor.config.json`: `android.adjustMarginsForEdgeToEdge` Capacitor 8'de kaldırıldı (bizde yok). Kenardan kenara ekran artık `plugins.SystemBars` ile yönetilir; `insetsHandling: "native"` (önerilen): WebView `viewport-fit=cover` ile `env(safe-area-inset-*)` değerlerini verir. `index.html` içindeki `viewport-fit=cover` KALMALI. Eski Android WebView'larda (Chromium < 140) sistem çubuğu payı kenar boşluğu olarak uygulanır; çentik / yan çubuk yerleşimini gerçek cihazda yeniden deneyin. CSS değişkeni (`--safe-area-inset-*`) isterseniz `insetsHandling` `"css"` yapılabilir.

### AndroidManifest.xml ve Info.plist notları (yatay kilit, izinler)
`android/app/src/main/AndroidManifest.xml`:
```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <!-- Socket.io sunucusuna bağlanmak için ZORUNLU (cap add android genelde ekler; yoksa ekleyin) -->
  <uses-permission android:name="android.permission.INTERNET" />

  <application ...>
    <activity
      android:name=".MainActivity"
      android:screenOrientation="sensorLandscape"
      android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation|density"
      android:launchMode="singleTask"
      android:exported="true">
      ...
    </activity>
  </application>
</manifest>
```
- `sensorLandscape`: iki yatay yön (sağa / sola) otomatik; dikeye dönmez. `density` Capacitor 8 şablonunda `configChanges` listesine eklenir (göç etmeyen eski projede elle ekleyin).
- Android 16 (API 36) büyük ekranlarda (tablet, katlanabilir; en küçük kenar >= 600 dp) uygulamanın `screenOrientation` kısıtını yok sayabilir; yatay kilit telefonlarda geçerlidir. Tablette dikey dönme uygulamayı bozuyorsa yerleşim `Layout.js` ile uyumludur ama elle deneyin.
- Geri tuşu: ek izin gerekmez; `@capacitor/app` eklentisi `js/utils/BackButton.js` içinde kullanılır.

`ios/App/App/Info.plist`:
```xml
<key>UISupportedInterfaceOrientations</key>
<array>
  <string>UIInterfaceOrientationLandscapeLeft</string>
  <string>UIInterfaceOrientationLandscapeRight</string>
</array>
<key>UISupportedInterfaceOrientations~ipad</key>
<array>
  <string>UIInterfaceOrientationLandscapeLeft</string>
  <string>UIInterfaceOrientationLandscapeRight</string>
</array>
```
iOS'ta ağ erişimi için ayrı izin yoktur (`https://` sunucu adresi yeterli; ATS düz `http://` adresini engeller).

## 2. Render.com'a yükleme (TEK servis: sunucu + oyun birlikte) — Revizyon 38
Sunucu artık `npm run build` ile üretilen `dist` klasörünü de yayınlar (`server/clientHost.js`). Böylece **tek bir Render servisi** hem oyunu (tarayıcıda `https://<servis>.onrender.com`) hem de socket sunucusunu verir; ayrı adres / CORS ayarı gerekmez.

1. **GitHub deposunun KÖKÜNDE** şunlar olmalı: `package.json`, `vite.config.js`, `index.html`, `js/`, `server/`. (GitHub'da depo sayfasını açıp `package.json` dosyasını kök listede görün; bir klasörün içindeyse aşağıdaki Root Directory'ye o klasörün adını yazın.) `node_modules`, `dist` ve `.env*` dosyalarını GÖNDERMEYİN (`.gitignore` bunu sağlar).
2. Render > New > Web Service > depoyu seçin. Ayarlar:
   - **Root Directory:** boş bırakın (package.json depo kökündeyse). `package.json` bir alt klasördeyse yalnızca o klasörün adı (örn. `vantage`). Klasör `js/` ve `server/` ile birlikte `package.json`'ı İÇERMELİ; sunucu `js/` klasörünü içe aktarır, ikisini ayırmayın.
   - **Runtime / Language:** Node
   - **Build Command:** `npm install --include=dev && npm run build`  (Render `NODE_ENV=production` iken devDependencies'i atlar; Vite orada olduğu için `--include=dev` şart)
   - **Start Command:** `npm start`  (= `node server/server.js`)
   - **Health Check Path:** `/health`
   - **Plan:** Free yalnızca deneme için (boşta uyur, yeniden başlatmada hesaplar / maçlar silinir).
3. **Environment** sekmesi (Add Environment Variable):
   | Anahtar | Değer | Not |
   |---|---|---|
   | `NODE_ENV` | `production` | Zorunlu: Render proxy'sinin arkasında doğru IP (hesap sınırı) ve güvenli mağaza kuralları |
   | `VITE_SERVER_URL` | `same-origin` | Zorunlu (derleme sırasında okunur): istemci sunucuyu kendi adresinde arar |
   | `NODE_VERSION` | `22` | Önerilir: `package.json` `engines.node` Revizyon 48'den beri `>=22.0.0` (Capacitor 8 CLI Node 22 ister) |
   | `ALLOW_TEST_PURCHASES` | (EKLEMEYİN) | Revizyon 40'tan beri üretimde **ETKİSİZ**: `1` verilse bile sunucu yok sayar ve Logs'a `[GÜVENLİK] ... YOK SAYILDI` yazar. Render'da varsa SİLİN |
   | `ALLOW_UNVERIFIED_AUTH_BONUS` | (EKLEMEYİN) | Aynı: üretimde etkisiz (yok sayılır). Render'da varsa SİLİN |
   `PORT` Render tarafından verilir (yazmayın). `CORS_ORIGIN` gerekmez: sunucu zaten tüm kaynaklara açıktır ve oyun aynı adreste çalışır. `VITE_IAP_MODE` / `VITE_ADS_MODE` / `VITE_AUTH_MODE` yalnızca geliştirme sunucusunda (`npm run dev`) okunur; üretim derlemesinde (`npm run build`) değerleri ne olursa olsun "test" seçilmez. Sunucu açılışında Logs'ta `[ortam] ÜRETİM: test satın alma KAPALI ...` satırını görmelisiniz; `[ortam] GELİŞTİRME` görürseniz Render'da `NODE_ENV=production` eksiktir (sunucu `RENDER` değişkenini görünce yine de kilitli kalır, ama ayarlayın).
4. Deploy bitince Logs'ta şu iki satırı görün: `VANTAGE sunucusu <port> portunda çalışıyor.` ve `İstemci yayında: /opt/render/project/src/dist`. İkincisi yerine "İstemci yayınlanmıyor (dist/index.html yok)" yazıyorsa derleme çalışmamıştır (Build Command'ı kontrol edin).
5. `https://<servis>.onrender.com/health` -> `{"ok":true,...}`; `https://<servis>.onrender.com/` -> oyun açılır. Telefonda aynı adresi tarayıcıdan açın (yatay tutun).
6. Capacitor uygulaması için (isteğe bağlı): `.env.production` içine `VITE_SERVER_URL=https://<servis>.onrender.com` yazıp `npm run build && npx cap sync`. (`same-origin` yalnızca tarayıcıda çalışır; uygulama içinde `capacitor://` adresi olduğundan tam adres gerekir.)
7. Değişken eklerken / değiştirirken: `VITE_` ile başlayanlar DERLEME sırasında gömülür; değiştirince **Manual Deploy > Clear build cache & deploy** yapın.
8. WebSocket sorunsuz çalışır. Ücretsiz plan boşta uyur (ilk bağlantı 30-60 sn) ve oyun durumu bellekte olduğu için yeniden başlatmada maçlar kaybolur; hesaplar kalıcı disk yoksa silinir (`VANTAGE_DATA_DIR`, bkz. Bölüm 0).

### Sık hatalar
- `ENOENT ... /opt/render/project/src/package.json`: Render depo kökünde `package.json` bulamadı. Dosyalar bir alt klasörde (ya da hiç yüklenmemiş): GitHub'da kontrol edin; alt klasördeyse Root Directory'ye o klasörün adını yazın veya dosyaları depo köküne taşıyın.
- Derleme "VITE_SERVER_URL tanımlı değil": Environment'a `VITE_SERVER_URL=same-origin` ekleyin ve yeniden derleyin.
- `vite: not found`: Build Command'da `--include=dev` yok.
- Sayfa açılıyor ama "sunucuya bağlanıyor...": `VITE_SERVER_URL` yanlış derlenmiş (cache temizleyip yeniden derleyin) ya da servis uykudan uyanıyor (60 sn bekleyin).

## 3. Mağaza politikaları (özet; yayından önce güncel kuralları doğrulayın)
**Ortak**
- Gizlilik Politikası URL'si zorunlu (toplanan veri: cihaz/kullanıcı kimliği, satın alma, reklam verisi).
- Reklam kullanımını ve reklam SDK'sının topladığı verileri beyan edin.
- Yaş derecelendirmesi anketini doldurun (savaş/şiddet teması). Bomba/nükleer içerik için dikkatli olun.
- Satın alınan Jetonların maç dışı hesaplarını sunucuda doğrulayın.

**Google Play**
- Dijital ürünler için Google Play Faturalandırma kullanılmalı; test modu IAP kabul edilmez.
- Data Safety formu, Reklam beyanı (Contains ads), hedef API seviyesi güncel olmalı.
- Hesap oluşturma sunuyorsanız hesap silme yolu (uygulama içi ve web bağlantısı) gerekir.
- Yeni kişisel geliştirici hesaplarında kapalı test şartı olabilir.

**App Store**
- Dijital ürünler için Apple IAP zorunlu; "Satın Alımları Geri Yükle" butonu gerekir (mağazada var).
- Üçüncü taraf girişi (Google) sunuyorsanız "Apple ile Giriş" de sunulmalı.
- Hesap oluşturma varsa uygulama içi hesap silme zorunlu.
- App Privacy (beslenme etiketi) ve reklam izleme için ATT izin penceresi gerekir.
- Rastgele ödüllü kutu kullanılmıyor; Jeton ile satılan bayraklar sabit içeriklidir (iyi).
- Gerçek ülke bayrakları ve tarihî bayraklar genelde sorun çıkarmaz; telifli karakter/marka kullanmayın.

## 4. Son kontroller
- [ ] Gerçek cihazda yatay kilit, çentik/kenar boşlukları, dokunmatik kaydırma/pinch test edildi
- [ ] Sunucu kopması / yeniden bağlanma test edildi
- [ ] Banner reklam YOK (R58: ana menüde de kaldırıldı; reklam geliri yalnızca ödüllü reklamlardan)
- [ ] Sürüm numaraları (versionCode / CFBundleVersion) artırıldı

## Sunucu hesabı / cüzdan (Parça 3)

- Jeton, XP, bayraklar ve satın alma kayıtları `server/data/accounts.json` içinde tutulur
  (`VANTAGE_DATA_DIR` ile değiştirilebilir). **Render'ın varsayılan diski geçicidir**:
  kalıcı disk (Persistent Disk) bağlayıp `VANTAGE_DATA_DIR` değerini o yola verin
  veya `server/database.js` içindeki `AccountStore`'u gerçek bir veritabanıyla değiştirin.
- Üretimde (`NODE_ENV=production`, ya da Render'ın kendi `RENDER` değişkeni) test satın alımları, doğrulanmamış hesap bağlama ve +10 Jeton bağlama ödülü **HER ZAMAN KAPALIDIR** (Revizyon 40, fail-closed). `ALLOW_TEST_PURCHASES=1` / `ALLOW_UNVERIFIED_AUTH_BONUS=1` üretimde YOK SAYILIR (bunlar yalnızca geliştirmede anlamlıdır ve orada zaten varsayılan açıktır). Gerçek IAP makbuz doğrulaması ve Google / Apple kimlik doğrulaması yazılana kadar üretimde satın alma ve hesap bağlama çalışmaz; bu bilinçli bir "beklemede" durumudur.
- Günlük sıfırlamalar (giriş ödülü, reklam sayaçları, Günün Teklifi) Türkiye saatine (UTC+3, gece 00:00) göredir.
- Reklam ödülü ve Google/Apple giriş bonusu henüz sunucuda doğrulanmıyor
  (AdMob SSV ve kimlik jetonu doğrulaması gerekir).

## Güvenlik ve oda yedeği (Revizyon 22)

Ortam değişkenleri (hepsi isteğe bağlı; varsayılanlar güvenlidir):

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `VANTAGE_TRUST_PROXY_HOPS` | üretimde `1`, aksi `0` | Sunucunun önündeki güvenilir proxy sayısı. Gerçek istemci IP'si `X-Forwarded-For` listesinin SONUNDAN bu kadar geriden alınır. Özel / loopback adresler (127.x, 10.x, 192.168.x …) "bilinmeyen" sayılır ve hiç sınırlanmaz. |
| `VANTAGE_ACCOUNTS_PER_IP` | `5` | Bir ağdan (IPv6 için /64) 24 saatte açılabilecek yeni hesap sayısı. `0` = kapalı. Mevcut hesaplar etkilenmez. |
| `VANTAGE_FLOOD_PER_SEC` | `80` | Bir bağlantının saniyede gönderebileceği en çok olay. Aşılırsa bağlantı kesilir. |
| `VANTAGE_ALLOW_EMPTY_DB` | kapalı | `1` ise hesap dosyası VE `.bak` bozuk olsa da sunucu boş hesaplarla açılır (bozuk dosyalar `.corrupt-*` saklanır). Yalnızca bilerek veri sıfırlarken kullanın. |
| `VANTAGE_IP_SALT` | otomatik | IP özetleri için tuz. Verilmezse `ipguard.json` içinde üretilip saklanır. Ham IP diske yazılmaz. |
| `VANTAGE_LOG_IP` | kapalı | `1` yapılırsa her bağlantının `address` / `X-Forwarded-For` / kullanılan IP değeri günlüğe yazılır. YALNIZCA ilk kurulumda proxy sayısını doğrulamak için açın, sonra kapatın. |
| `VANTAGE_SNAPSHOTS` | açık | `0` = oda yedeği kapalı. |
| `VANTAGE_SNAPSHOT_MS` | `10000` | Oda yedeği aralığı (ms). |
| `VANTAGE_MAX_ROOMS` | `8` | Aynı anda açık olabilecek GERÇEK maç odası sayısı (lobi + maç + bitiş bekleyen). Dolunca yeni lobi/parti başlatılmaz; oyuncuya "Sunucu yoğun. Biraz sonra tekrar denenebilir." gösterilir (`server_busy`). Eğitim (bot) odaları ayrı sayılır: sınır bunun 4 katıdır (varsayılan 32), böylece yeni oyuncular gerçek maç kapasitesini yemez. Geçersiz / 0 / negatif değer varsayılana döner. Yeniden başlatmada yedekten geri yüklenen odalar sınıra takılmaz. Render Starter (0,5 CPU / 512 MB) için 8 başlangıç değeridir; gerçek yük ölçülmeden artırılmamalıdır. |

- **Oda yedeği** oynanmakta olan maçları `rooms.json` dosyasına (hesap dosyasıyla aynı klasör) yazar. Sunucu yeniden başlarsa maç geri yüklenir, oyuncular normal yeniden bağlanma akışıyla (45 sn içinde) döner; dönmeyenin yerine AI devralır. **Kalıcı disk (`VANTAGE_DATA_DIR`) şarttır**; geçici diskte yedek de silinir.
- Render'da proxy sayısını doğrulamak için: `VANTAGE_LOG_IP=1` ile açın, telefondan bağlanın, günlükte `kullanılan=` değerinin kendi IP'niz olduğunu görün (bir IP sitesinden bakabilirsiniz). Başka bir sunucunun / proxy'nin IP'si görünüyorsa `VANTAGE_TRUST_PROXY_HOPS` değerini ayarlayın.

## Sezon sistemi (Revizyon 25)
- [ ] **Yayın ayını kontrol et:** `js/data/season.js` → `SEASON_RULES.epochMonth` Sezon 1'in ayıdır (şu an `2026-12`). Oyunu başka bir ayda yayınlıyorsan yalnızca bunu o aya çevir; aksi hâlde oyuncular "Sezon 2" ya da daha ileri bir sezonla başlar. Sunucu ve istemci birlikte güncellenmeli (aynı dosya).
- [ ] **Sunucu saati doğru olmalı.** Gün ve sezon sınırı sunucunun saatine ve Türkiye saatine (UTC+3, yaz saati yok) göre hesaplanır. Render'da saat UTC'dir; sorun değil, hesap UTC'den yapılır.
- [ ] **Her ay yeni sezon içeriği ekle.** Yalnızca Sezon 1 tanımlıdır. Sonraki aylar için `SEASON_DEFS`'e giriş + `cosmetics.js` / `flags.js`'e sezon kozmetikleri eklenmezse oyuncular yalnızca Jeton içeren yedek hat görür.
- Hesapta yeni alanlar: `season`, `seasonClaims`, `hasUnlockedRanked` (eski kayıtlar ilk girişte kendiliğinden tamamlanır; elle göç gerekmez).
- Sezon Bileti (ücretli hat) AÇIKTIR (`SEASON_PREMIUM.enabled = true`, Revizyon 32); Jeton ile alınır, ayrı IAP ürünü yoktur.

## Sosyal ve İstatistik Paketi (Revizyon 26)
- [ ] **Liderlik herkese açık bir listedir ve adlar denetlenmez.** Yayından önce bir küfür / taklit-ad filtresi ve şikâyet / gizleme yolu ekle; gizlilik metninde liderlikte ad, XP / LP ve bayrağın herkese gösterildiğini belirt (hesap kimliği ve gizli anahtar asla gönderilmez).
- [ ] Hesapta yeni alanlar: `career` (toplam karo / bomba / eleme / MVP, bomba türleri) ve `displayName` (liderlikte görünen ad, lobiye girişte kaydedilir). Eski kayıtlar ilk girişte kendiliğinden tamamlanır; elle göç gerekmez.
- Liderlik her 30 sn'de bir tüm hesapları tarayıp yeniden kurar (önbellek, hesap başına dakikada 20 istek). Hesaplar `accounts.json` içinde durduğu sürece sorun yok; hesap sayısı on binleri aşınca gerçek veritabanına geçerken sıralamayı veritabanı sorgusuyla (indeks / sıralı küme) yap.
- `reportFor` yalnızca ilk 8 satırı + oyuncunun kendi satırını gönderir; rapor maç sonunda tek seferliktir, saklanmaz.

## Sınırsız bina yığma ve Askeri İşaret (Revizyon 27)
- Bina seviyesi / yükseltme sistemi kaldırıldı; yeni ağ olayı eklenmedi, eski `action:upgrade` yoktur. Bina yığını sunucu haritasında `map.stack` ile tutulur ve oda yedeğinde paketli bina değeriyle taşınır (ek dosya / göç yok). **Dikkat:** Rev24-26'dan kalan `rooms.json` (sürmekte olan maç yedeği) yeni sunucuda bina seviyesini yığın sayısı olarak yorumlar; sunucuyu Rev27'ye geçirirken aktif maç olmasın ya da `rooms.json` silinsin.
- Yeni ağ olayları: `action:emote` (sunucu: oyuncu başına 10 sn bekleme + 12 eylem/sn bağlantı sınırı), `view:report` (soket başına dakikada 90), `emote:show` (sunucu → yalnızca sınır komşularına ve kamerası gönderen karoyu gören oyunculara), `account:buyEmote` (hesap başına dakikada 30).
- Hesapta yeni alan: `ownedEmotes` (sahip olunan işaret kimlikleri; eski kayıtlar boş dizi olarak açılır, elle göç gerekmez). Yeni işaret eklemek için `js/data/emotes.js` + `js/ui/Icons.js` (ikon) güncellenir; fiyat `STORE_CONFIG.cosmeticPrices` nadirlik basamağından gelir.
- [ ] Gizlilik / içerik: işaretler sabit katalogdur (serbest metin yok) ama oyuncular arasında iletişim sayılır; mağaza incelemesinde "kullanıcı etkileşimi" beyanını gözden geçir. Susturma / engelleme seçeneği yok (yayın öncesi eklenmesi önerilir).
- [ ] Gerçek iki cihazla kamera süzgecini doğrula (uzaktaki oyuncu işareti almamalı); `view:report` sıklığı Render'da ağ gecikmesiyle sınanmalı.

## Eğitim, Envanter, ekonomi ve denetim (Revizyon 28)
- Yeni ağ olayları: `tutorial:progress`, `tutorial:complete`, `tutorial:skip` (hesap başına dakikada 6). Hesapta yeni alanlar: `hasCompletedTutorial`, `tutorialAttempts` (eski kayıtlar ilk girişte kendiliğinden tamamlanır; elle göç yok). Yeni dosya: `server/tutorial.js`. İstemcide yeni sahne: `InventoryScene` (ek ağ olayı yok; mevcut `account:equip*` kullanılır).
- `VANTAGE_TUTORIAL=0` eğitimi kapatır (yalnızca test / acil durum). Eğitim odası `rooms.json` yedeğine yazılmaz.
- Revizyon B2a: eğitimde deneme SINIRI yoktur (`tutorialAttempts` yalnızca sayaç); takılan oyuncu görev kutusundaki ATLA ile çıkar (`tutorial:skip`, ödül verilmez). Hızlı maçta insan oyunculardan biri 3'ten az maç oynadıysa botlar 4:00 yerine yaklaşık 6:00'da uyanır (kaynak bonusu yok; ayar kodda `NEWCOMER_AI`, ortam değişkeni yok).
- **Jeton güvenliği (yayın öncesi zorunlu):**
  - [x] (Revizyon 40) Kapı artık fail-closed: Render'da `NODE_ENV=production` unutulsa bile (`RENDER` değişkeni algılanır) ve `ALLOW_*` bayrakları açık kalsa bile test satın alma / doğrulanmamış bağlama KAPALIDIR. Yine de `NODE_ENV=production` ayarlayın, `ALLOW_TEST_PURCHASES` ve `ALLOW_UNVERIFIED_AUTH_BONUS` değişkenlerini SİLİN ve açılışta Logs'ta `[ortam] ÜRETİM` satırını görün.
  - [ ] Gerçek IAP için sunucu tarafı makbuz doğrulaması (Google Play Developer API / App Store Server API) yazılmadan satın alma açma; `server/database.js` -> `claim` -> `iap` dalındaki TODO.
  - [ ] Ödüllü reklam için AdMob SSV (sunucu tarafı doğrulama) bağlanana kadar ödül küçük ve sınırlıdır (günlük sınır + 5 sn aralık).
  - Eğitim hiçbir ödül vermez (Jeton yok), bu yüzden yeni hesap açarak Jeton kasma yolu yoktur. IP başına yeni hesap sınırı (`VANTAGE_ACCOUNTS_PER_IP`) yine de açık kalsın.
- İstemci `account:hello` yenilemesi 8 sn'de bir ile sınırlıdır (sunucu sınırı soket başına 10/dk); sunucu sınırını düşürürsen `REFRESH_MIN_MS` (`js/systems/Network.js`) değerini de büyüt.
- Bina fiyat merdiveni `js/config.js` -> `BUILDING_PRICE_STEP` + `PRICE_EXP_COUNT`; sunucu ve istemci aynı dosyayı kullanır, ayrı güncelleme gerekmez. Sürmekte olan maçta fiyat, yeni sunucu başlayınca anında yeni eğriye göre hesaplanır.

## Hız ve Denge Paketi, inşa sistemi (Revizyon 29)
- **Yeni sunucu dosyası:** `js/systems/Construction.js` (inşa kayıtları; sunucu yetkili). Sunucu `server/` ve `js/` klasörlerini birlikte yayınla; `setup.sh` bunu zaten yazar.
- **Ağ:** yeni istemci olayı `action:cancelBuild` (yük: `{ id }`); yeni sunucu olayları `bomb:warning` (yalnızca hedefe), `protection:end`, `build:start|done|cancel|lost`. `world:snapshot` artık `constructions` taşır; `world:stats` `you.protectMs` ve `you.builds` taşır. Eski istemci yeni sunucuyla bağlanırsa yalnızca yeni toast'ları görmez (yok sayılır); yine de ikisini birlikte güncelle.
- **Oda yedeği:** `roomSnapshot` artık inşa kayıtlarını, geri dönüş kuyruğunu ve geri çekilme kilitlerini içerir; eski yedekler (bu alanlar yok) sorunsuz yüklenir.
- **Revizyon 30:** yeni sunucu olayı `gold:gain` `{ owner, amount }` (yalnızca fetihi yapan oyuncuya, `combat:events` içinde); eğitim Fabrika / Şehir adımı artık `build:done` ile sayılır; Liman geliri yığında 0,92^(n-1) verimle. Eski istemci `gold:gain`'i yok sayar (balon çıkmaz); istemci + sunucu birlikte güncellenmeli.
- **Revizyon 31 (zırh):** `accounts.json` her kayıtta `accounts.json.bak` ile yedeklenir (aynı klasör; kalıcı diskte durmalı). Dosya bozulursa sunucu `.bak`'tan açılır ve bozuk dosyayı `accounts.json.corrupt-*` olarak saklar; ikisi de bozuksa sunucu **bilerek açılmaz** (`exit 1`, günlükte "AÇILMADI"). Bilerek sıfırdan başlamak için `VANTAGE_ALLOW_EMPTY_DB=1`. Süreç düzeyi hata yakalayıcıları tek hatada sunucuyu ayakta tutar; 10 sn'de 10'dan fazla hata olursa güvenli kapanıp çıkış koduyla biter (Render sunucuyu yeniden açar: **Auto-Restart açık olmalı**). Eski `.corrupt-*` dosyalarını zaman zaman silin.
- **Ortam değişkenleri:** `VANTAGE_PROTECT=0` ve `VANTAGE_BUILD_SCALE=0` yalnızca testler içindir. **Render'da ayarlama** (doğuş koruması ve inşa süreleri açık kalmalı).
- **Denge ayarı:** tüm sayılar `js/config.js` ve `js/systems/Combat.js` -> `COMBAT_CONFIG`; değiştirince sunucu + istemci birlikte yayınlanmalı (ikisi aynı dosyaları kullanır).

## Mağaza ürünleri (Google Play Console / App Store Connect)
Tüketilebilir (Jeton): `tokens_120` $0.99 · `tokens_380` $2.99 · `tokens_700` $4.99 · `tokens_1500` $9.99 · `tokens_3300` $19.99 · `tokens_9000` $49.99 · `tokens_20000` $99.99
Tüketilemez: `remove_ads` $2.99 ("Destekçi Paketi": günlük otomatik +5 Jeton + ilk 3 maçta XP x2 + Destekçi kozmetikleri)
- ID'ler `js/config.js -> IAP.packages` ve `STORE_CONFIG.removeAds.id` ile birebir aynı olmalı.
- Fiyatları ABD doları şablonuyla girin; diğer ülkeler için mağazanın otomatik bölgesel fiyatını kullanın.
- Sunucu makbuz doğrulaması bağlanana kadar `NODE_ENV=production` iken satın alma kapalıdır (güvenlik).

## Revizyon 32 (yıllık sezon + Sezon Bileti, mobil güvenli alan, bayraklar, plakalar, renkler)
- **Yeni dosyalar (sunucu + istemci birlikte yayınlanmalı):** `js/data/season1.js` (Sezon 1 hatları), `js/data/countryFlags.js` (bayraklar kodla), `js/ui/PlateMetrics.js`, `js/ui/Layout.js` (dokunma / güvenli alan), `server/colors.js` (mat palet ataması). `setup.sh` hepsini yazar.
- **Ağ:** yeni istemci olayı `account:buySeasonPass` (boş yük, ack). Eski istemci bu olayı göndermez; yeni istemci eski sunucuya bu olayı gönderirse yanıt alamaz (zaman aşımı): ikisini birlikte güncelle. `wallet.season` yeni alanlar taşır: `claimedPremium`, `premium`, `premiumEnabled`, `ticketPrice`, `xpBonusPct`, `started`, `startsAt`, `endsAt`, `daysToStart`, `prev.premiumTiers`.
- **Takvim:** Sezon 1 = 1 Ocak 2027 00:00 Türkiye saati. Test / hazırlık için kaydırmak üzere `VANTAGE_SEASON_EPOCH_YEAR` (2000-2200; geçersizse yok sayılır). **Üretimde AYARLAMAYIN.** Sezon numarası gün anahtarından türer: sunucu saati (UTC) doğru olmalı.
- **Mevcut hesaplar:** aylık sezon verisi olan hesaplar sezon numarası değişince eskisi gibi otomatik toplanıp sıfırlanır; 2027'den önce sezon XP'si sayılmaz (ön sezon).
- **Sezon Bileti geliri:** bilet Jeton ile alınır (1.200); fiyat ve bonus `js/data/season.js -> SEASON_PREMIUM`. Değiştirirsen sunucu + istemci birlikte yayınlanmalı. Yeni sezon eklemek: `js/data/season.js` içinde sezon tanımı + `season1.js` benzeri hat dosyası (60 kademe x 2 hat), kataloglara `earn: { kind:'season', season, tier[, track:'premium'] }` ile öğeler. `t61` bu kuralları denetler.
- **Android / iOS (Capacitor):** `capacitor.config.json` -> `StatusBar.overlaysWebView: false`, `ios.contentInset: "never"`; `index.html` `viewport-fit=cover` + `--safe-top/right/bottom` CSS değişkenleri. Çentikli cihazda gerçek test kullanıcıda.
- **Kullanıcıya görünür değişiklik:** oyuncu rengi paleti mat tonlara geçti; varsayılan oyuncu adı "Kmd.".

## Revizyon 33 (fiyatlandırma ve monetizasyon)
- **Mağazada YENİ ürünler oluşturun (yayın öncesi zorunlu):** `tokens_380` ($2.99) ve `tokens_20000` ($99.99), tüketilebilir. ID'ler `js/config.js -> IAP.packages` ile birebir aynı olmalı. Mağazada ürün yoksa o paket satın alınamaz (kullanıcı hata görür); sunucu ise her iki ID'yi de kabul eder.
- **Fiyat basamakları:** $0.99 / 2.99 / 4.99 / 9.99 / 19.99 / 49.99 / 99.99 (120 / 380 / 700 / 1.500 / 3.300 / 9.000 / 20.000 Jeton). Ülke fiyatlarını mağazanın otomatik bölgesel fiyatıyla girin; **Türkiye'de $9.99 paketin TL karşılığını yayından önce kontrol edin** (bilet paketi). Bu değer araştırılmadı.
- **İlk alım bonusu:** %50, en fazla 750 Jeton (`IAP.firstPurchaseBonusMaxTokens`). Sunucu (`calcIapTokens`) uygular; istemci yalnızca gösterir. Önceden ilk alımını yapmış hesaplar etkilenmez.
- **Reklam ödülü:** Jeton reklamı +1 Jeton (eskiden +3); günlük sınır 5 aynı. Destekçi Paketi'nin günlük otomatik ödülü `ADS.maxPerDay x ADS.shopExitReward` = 5 Jeton (eskiden 15). Satın almış Destekçilerin hakkı bundan sonra 5 Jeton/gün olur: **Destekçi paketini satışa açtıysanız mevcut sahipleri bilgilendirin.**
- **Kozmetik fiyatları:** Destansı 900 -> 450 (diğer slotlarda 400-700); Efsanevi 1.800 aynı; yeni MİKRO katman 25 Jeton (9 satılan Yaygın unvan: `js/data/cosmetics.js -> MICRO_IDS`). Sezon Bileti 1.200 sabit. **Önceden eski fiyattan alınan ürünlere iade yoktur.**
- **Yapılandırma tek yerde:** tüm değerler `js/config.js` (+ `js/data/cosmetics.js -> SLOT_PRICES`); sunucu ve istemci aynı dosyaları kullanır, birlikte yayınlanmalı. Eski istemci yeni sunucuya bağlanırsa ürün fiyatlarını eski gösterir ama sunucu yeni fiyatı uygular.
- [ ] Gerçek IAP makbuz doğrulaması hâlâ yazılmadı (yukarıdaki uyarılar geçerli); yeni iki paket için ek iş gerekmez.

## Revizyon 34 (Giriş, Ayarlar, hesap bağlama / silme)
- **Ortam değişkeni:** `ALLOW_UNVERIFIED_AUTH_BONUS=1` hem "+10 Jeton bağlama ödülünü" hem **hesap bağlamayı** (`account:link`) açardı. Revizyon 40'tan beri üretimde (`NODE_ENV=production` / Render) **bayrak yok sayılır, her zaman KAPALI**: bağlama `auth_disabled` döner ve oyuncular misafir kalır. Google ID token / Apple identity token sunucuda doğrulanmadan bunu AÇMAYIN (kimliği bilen hesabı devralır).
- **Veri biçimi:** `accounts.json` kayıtlarına iki alan eklendi: `link` ({provider, hash, label, at}; ham kimlik saklanmaz) ve `extraSecretHashes` (ek cihaz anahtarları). Eski kayıtlar yüklenirken tamamlanır; geriye dönük sorun yok. Geri dönüş (eski sürüme) güvenlidir: eski kod bu alanları yok sayar, ama çok cihazlı girişte eklenen anahtarlar eski sürümde geçersiz olur.
- **Yeni socket olayları:** `account:link`, `account:logout`, `account:delete` (config.js `NET_EVENTS`). Sunucu ve istemci birlikte yayınlanmalı; eski istemci yeni sunucuda çalışır (yeni olayları kullanmaz) ama menüdeki Ayarlar / Giriş ekranı olmaz ve eski istemcinin menüdeki "Google / Apple ile Giriş" düğmesi bonus isterken `not_linked` yanıtı alır (bonus verilmez).
- **Hesap silme ve yedekler:** silme `accounts.json` ve `accounts.json.bak` dosyalarını yeniden yazar. Barındırma sağlayıcınızın disk anlık görüntüleri / dış yedekleri bunu KAPSAMAZ: saklama süresini gizlilik metninde belirtin.
- **Mağaza gereklilikleri:**
  - Apple: uygulamada Google gibi üçüncü taraf giriş sunuyorsanız **Apple ile Giriş** de sunulmalıdır; iOS derlemesinde "Hesabı Bağla" düğmesi Apple'ı kullanır (`defaultProvider()`). Hesap silme uygulama içinden yapılabilir olmalı (Ayarlar > Hesabı Sil: yapıldı).
  - Google Play: Data Safety formunda hesap silme bildirimi + **hesap silme için web bağlantısı** (uygulamayı yüklemeden silme isteği) gerekir; bu bağlantı henüz YOK.
  - Her iki mağaza için gerçek Gizlilik Politikası adresi gerekir: `.env` içine `VITE_PRIVACY_URL` ve `VITE_TERMS_URL` (https) verirseniz uygulama içi pencere yerine tarayıcıda o adres açılır.
- **Sürüm:** `js/data/legal.js -> APP_VERSION` (Ayarlar ve menüde görünür); `package.json` ve Capacitor sürümüyle elle eşleştirin.
- **Hız sınırları:** `account:link` 6/dk, `account:logout` 10/dk, `account:delete` 3/dk (bağlantı başına).

## Revizyon 35 (gelir stratejisi, liman sistemi)
- **Yeni mağaza ürünleri (Google Play Console / App Store Connect), hepsi TÜKETİLEBİLİR:** `starter_pack` $2.99 · `weekly_offer` $4.99 · `salary_card` $4.99. Kimlikler `js/data/offers.js -> OFFERS` ile birebir aynı olmalı. Sezon bileti / Kademe Atlatma / Arşiv Jetonla alınır (mağaza ürünü gerekmez).
- **Gerçek ödemeye geçerken (son adım):** (1) Google Play Billing / StoreKit bağlayın (`js/systems/IAP.js` sağlayıcısı); (2) sunucuda makbuz doğrulaması olmadan `NODE_ENV=production` iken satın alma KAPALIDIR (`allowTestPurchases` kapısı); (3) mağaza akışından ÖNCE uygunluk denetimini istemcide yapın (`IAP.purchaseOffer` bunu zaten yapar: sunucunun reddedeceği ürün için ödeme açılmaz); (4) tüketilebilir ürünleri sunucu onayından sonra tüketin, iade / geri alma olaylarını (Play RTDN / App Store Server Notifications) ele alın; Maaş Kartı ve Haftalık / Başlangıç teklifleri için iade durumunda sunucu kaydının geri alınması şu an YOK.
- **Veri biçimi:** hesap kaydına `offers` alanı eklendi ({starterFrom, starterBought, weekly, salary}); eski kayıtlar yüklenirken tamamlanır. Geri dönüş (eski sürüme) güvenlidir (eski kod alanı yok sayar; alınmış teklifler eski sürümde görünmez).
- **Yeni socket olayları:** `account:buyArchive` (hız sınırı 30/dk), `action:warship` (maç içi eylem hız sınırı ortak). Sunucu ve istemci BİRLİKTE yayınlanmalı: eski istemci yeni sunucuda çalışır (yeni özellikleri görmez); yeni istemci eski sunucuda teklif sayfasında uyarı gösterir ve savaş gemisi isteği yanıtsız kalır.
- **Oda yedeği (`roomSnapshot`):** yeni `trade` alanı (ticaret + savaş gemileri). Eski yedek alansız yüklenir (gemisiz başlar). Yeniden başlatmada yoldaki ticaret gemileri yedekten devam eder ve yükünü öder; yeniden bağlanan istemci yoldaki gemi animasyonunu görmez.
- **Liman sistemi ayarları:** hepsi `js/systems/Trade.js -> TRADE_CONFIG` içinde (aralık, yük, hız, savaş gemisi maliyeti / menzil / gümrük oranı); sunucu ve istemci aynı dosyayı kullanır. Ortam değişkeni YOK. Ağ yükü: yolculuk olayları ilgi alanı süzgecinden geçer; `world:stats` her saniye savaş gemisi listesini (en çok birkaç düzine kayıt) ekler.
- **Denge uyarısı:** ticaret geliri ve gümrük oranı simülasyonla ayarlanmadı; yayından sonra ilk haftada altın akışı (oyuncu başına dk) izlenmeli, gerekirse yalnızca `TRADE_CONFIG` değerleri değiştirilir.

## Revizyon 36 (mağaza sırası, Şehir etkileri, gemi rotaları, giriş ekranı, harita yeniden çizimi)

- **Yeni ortam değişkeni, veri alanı veya socket olayı YOK.** Veri biçimi değişmedi; geri dönüş (eski sürüme) güvenlidir.
- **Sunucu ve istemci BİRLİKTE yayınlanmalı:** yeni sunucu `city:recruits` olayını yayar (eski istemci bu olayı yok sayar: bildirim ve anında asker yansıması görünmez, bir sonraki senkronda doğru değer gelir); eski sunucu + yeni istemci çalışır, yalnızca Şehir bildirimi gelmez. Gemi rotası (`SeaPath.js`) ve harita çizimi paylaşılan dosyalardır; sunucu `js/` klasörünü istemciyle aynı sürümden almalıdır.
- **Denge ayarları** tek yerde: Şehir (`config.js -> CITY_EFFECTS`: kapasite, garnizon oranı %40, üretim eki +%5 / üst sınır +%50), sahipsiz toprak genişleme (`js/systems/Combat.js` içindeki genişleme tablosu ve tavan). Yayından sonra ilk hafta: ortalama maç süresi, harita doluluğu ve Şehir sayısı / oyuncu izlenmeli.
- **Harita çizimi (yalnızca istemci):** ek paket / varlık yok; dört 1440x570 kanvas dokusu (~13 MB). Düşük bellekli cihazlarda `js/ui/MapRenderer.js` başındaki `R` (karo başına piksel) düşürülebilir. Kare başı bütçe `js/data/settings.js -> mapBudgetMs` (Düşük 3 / Orta 5 / Yüksek 8 ms). Capacitor sürümünde ilk açılışta bir kez ~120 ms gürültü üretimi olur.
- **Giriş ekranı:** `vantage.howto.v1` yerel depolama anahtarı ("NASIL OYNANIR" görüldü). Yeni dosyalar: `js/data/howto.js`, `js/ui/AuthArt.js`, `js/ui/MapRenderer.js`, `js/ui/StoreSort.js`, `js/systems/SeaPath.js`; `setup.sh` bunları içerir.
- **Gerçek cihaz / Render denemeleri sizde:** harita performansı (FPS, ısınma, bellek), giriş geçişi, dokunma alanları.
- **Sunucu yükü düzeltmesi (Revizyon 36 sonrası):** gemi hedef seçimi artık en çok `TRADE_CONFIG.pickRouteChecks` (6) rota hesaplar; eski sürümde kalabalık odada sunucu saniyelerce donuyordu. Render'a `js/systems/Trade.js` dahil TÜM `js/` ve `server/` klasörünü birlikte yükleyin. Yayından sonra Render Metrics > CPU ve günlükteki `[güvenlik]` / bağlantı kopması satırlarını izleyin.

## Revizyon 37 (giriş ekranı, Günün Teklifi, bağlantı teşhisi)

- **Yeni ortam değişkeni, veri alanı veya socket olayı YOK.** Geri dönüş güvenlidir.
- **Sunucu ve istemci BİRLİKTE yayınlanmalı; TÜM `js/` ve `server/` klasörünü yükleyin.** Yeni paylaşılan dosyalar: `js/ui/TitleWorld.js` (istemci), `js/data/deals.js` (Günün Teklifi sunucuda da hesaplanır). Eksik `js/` klasörü "sunucuya bağlanıyor..." takılmasının tipik sebebidir.
- **Sunucu sağlık günlüğü:** `[sağlık]` satırları (olay döngüsü gecikmesi > 700 ms uyarısı ve 60 sn'lik özet) ile `Ayrıldı: <id> (<sebep>)`. Render > Logs'ta bunları izleyin. Ek maliyet ihmal edilebilir (500 ms'lik sayaç).
- **Render uyku (ücretsiz plan):** 15 dk işlem yoksa servis uyur; ilk bağlantı 30-60 sn sürebilir ("sunucuya bağlanıyor..."). Canlı oyun için ücretli plan ya da düzenli ping önerilir.
- **İstemci:** `VITE_SERVER_URL` doğru ve `https://` olmalı; Capacitor derlemesinde `npm run build` sonrası `npx cap sync`.
- **Giriş haritası (yalnızca istemci):** ek paket / varlık yok; ~13 MB geçici doku, giriş ekranından çıkınca serbest bırakılır. Kapatmak için `js/data/settings.js` içinde ilgili profilde `titleMap: false`.
- **Gerçek cihaz / Render denemeleri sizde.**

## Revizyon 38 (Render tek servis: istemci sunucudan yayınlanır)
- **Yeni dosyalar:** `server/clientHost.js` (dist yayınlama), `.gitignore`. **Değişen:** `server/server.js` (yalnızca `mountClient` çağrısı + açılış günlüğü), `js/systems/Network.js` (`VITE_SERVER_URL=same-origin`), `vite.config.js` (hata mesajı).
- Yeni ortam değişkeni: `VITE_SERVER_URL=same-origin` (derleme), isteğe bağlı `VANTAGE_CLIENT_DIR` (dist yolu). `dist` yoksa sunucu eskisi gibi yalnızca API / socket sunucusu olarak çalışır.
- Önbellek: `index.html` her seferinde doğrulanır, `assets/` içindeki karma adlı dosyalar 1 yıl önbelleğe alınır; yeni sürüm yayınlanınca oyuncular yenilemeyle günceli alır.

## Revizyon 39 (Mobil UI/UX: dokunma hedefleri, baş parmak bölgesi, güvenli alan, İNŞA menüsü)
- **Yalnızca istemci değişti** (`js/`); sunucu, ortam değişkeni, veri alanı veya socket olayı YOK. Render'da yeniden dağıtım yeterli (`js/` klasörünün TAMAMINI yükleyin; yeni dosya yok, `Layout.js`, `HUD.js`, `GameScene.js`, `Tutorial.js`, `VolumePanel.js`, `SettingRows.js` ve 10 sahne değişti).
- Capacitor: `npm run build` sonrası `npx cap sync`. `index.html` içindeki `viewport-fit=cover` KALMALI; çentik payları buna bağlı.
- Geri dönüş güvenli: eski sürümün js klasörüne dönmek yeterli.

## Revizyon 40 (güvenlik sertleştirmesi: fail-closed ortam kapısı, test arayüzü üretimden çıkarıldı, zombi soket, ittifak snapshot)
- **Yeni dosyalar:** `server/envGuard.js`, `js/utils/DevTools.js`, `js/utils/TestProviders.js`, `js/utils/TestProvidersStub.js`, `scripts/verifyBuild.mjs`. **Değişen:** `server/server.js`, `server/database.js`, `js/systems/{Combat,ClientWorld,Network,IAP,Auth}.js`, `js/utils/{Ads,TestUI}.js`, `js/scenes/MenuScene.js`, `js/config.js`, `vite.config.js`, `package.json` (`build` komutu). **Yeni socket olayı:** `net:ping` (ack). Sunucu ve istemci BİRLİKTE yayınlanmalı (`js/`, `server/`, `scripts/`, `vite.config.js`, `package.json` TAMAMI).
- **Render'da yapılacak (bir kez):** (1) Environment'tan `ALLOW_TEST_PURCHASES` ve `ALLOW_UNVERIFIED_AUTH_BONUS` silinmiş olsun (siz sildiniz); (2) `NODE_ENV=production` ve `VITE_SERVER_URL=same-origin` kalsın; (3) Build Command `npm install && npm run build` kalsın: `build` artık `vite build` sonrası `scripts/verifyBuild.mjs` çalıştırır ve paketin içinde sahte test penceresi kalıntısı bulursa derleme BAŞARISIZ olur (Render'da dağıtım durur; bu bilinçlidir). Yalnızca yerel deneme için `VANTAGE_SKIP_BUILD_VERIFY=1`; Render'da KULLANMAYIN.
- **Üretim algılama:** `NODE_ENV=production` (büyük / küçük harf fark etmez) **veya** barındırma değişkenlerinden biri (`RENDER`, `RENDER_SERVICE_ID`, `RENDER_EXTERNAL_URL`, `RAILWAY_ENVIRONMENT`, `FLY_APP_NAME`, `DYNO`, `K_SERVICE`) **veya** `VANTAGE_FORCE_PRODUCTION=1`. Bunlardan biri varsa test satın alma, doğrulanmamış hesap bağlama ve bağlama ödülü kapalıdır. Logs'ta açılışta `[ortam] ÜRETİM ...` görünür; bayrak unutulmuşsa ayrıca `[GÜVENLİK] ALLOW_... üretimde YOK SAYILDI` uyarısı çıkar.
- **Cüzdan alanı:** `account:state` / cüzdana `serverProduction` (bool) eklendi. İstemci bunu görünce (geliştirme istemcisi üretim sunucusuna bağlansa bile) sahte sağlayıcıları kullanmaz. Eski istemci alanı yok sayar.
- **Ağ:** `net:ping` (olay başına 30 / dk, her zaman ack döner; sınır aşılsa bile `rate_limited` ack'i gelir, istemci bunu "canlı" sayar). Ön plana dönüşte istemci ping atar, 2 sn içinde ack ya da başka hiçbir sunucu paketi gelmezse soketi yeniler ve `session:resume` ile maça döner. Eski sunucuya (ping bilmeyen) karşı yeni istemci lobide / menüde her ön plana dönüşte bir kez yeniden bağlanabilir; maçta `world:stats` paketleri geldiği için bağlantı korunur. Sunucu ve istemciyi birlikte yayınlayın.
- **`world:snapshot`:** yeniden bağlanma snapshot'ına `diplomacy` ({ allies, traitors, proposalsIn }) eklendi; yalnızca o oyuncuya gider (ittifaklar özel). Maç başı oda yayınında bu alan yoktur.
- **Geri dönüş:** önceki sürüme dönmek güvenlidir (veri biçimi değişmedi); yalnızca `ALLOW_*` bayrakları geri dönülen eski sürümde yeniden etkili olur, o yüzden Render'da silinmiş kalmaları gerekir.


## Revizyon 41 (kare paketi, ev rezervi, çıkarma, plaka, savaş gemisi istasyonu, hız eğrisi)
- **Değişen sunucu dosyaları:** `server/server.js` (eğitim hakkı `beginMatch`'te; `handleAttack` / `handleNaval` rakipte %75'e zorlar; `handleWarship` `{stationTile}` kabul eder), `server/database.js` (yalnızca yorum). Veri biçimi aynı; **eski kayıtlar bozulmaz**, önceki sürüme dönmek güvenli.
- **Ağ:** `action:warship` yükü `{stationTile}` (yeni) ya da `{portTile}` (eski). Eski istemci eski yükü göndermeye devam eder. `exportState` / `importState` saldırıya `tileLimit`, `homeFloor` alanlarını ekler (eski yedekte yoksa 0 / sınırsız kabul edilir).
- **Render:** ek ortam değişkeni YOK; yeniden dağıtım yeterli. Kare paketi ve hız değerleri `COMBAT_CONFIG` içindedir (`neutralPackages`, `maxCommitPercent`, `targetSnapRadius`, `speedScaleTroops`, `neutralSpeedScaleTroops`); dengeyi oynamak için yalnızca bu sabitler değişir.
- **Doğrulama:** Vite derlemesi bu ortamda çalıştırılamadığı için Render'da ya da yerelde `npm run build` (ardından `verifyBuild`) bir kez denenmelidir; otomatik testler dağıtım paketinde değil, geliştirme ortamındadır.

## Revizyon 42 (2.5D bina görselleri)
- **Yeni dosya:** `js/ui/BuildingArt.js` (yalnızca istemci). **Değişen:** `js/scenes/GameScene.js` (bitmiş binalar Image havuzundan; `_drawBuildingShape` sonuna `skipIcon`). Sunucu, ağ ve veri biçimi değişmedi; önceki sürüme dönmek güvenli.
- **Dağıtım:** ek ayar yok. Görsel bellek: ilk görünüşte bina türü başına bir doku (Şehir ve Karakol için sahip rengi başına). Bir oyunda en çok birkaç MB.
- **Doğrulama:** Vite derlemesi bu ortamda çalıştırılamadı; Render'da `npm run build` ve ardından oyunda her bina türünü bir kez kurup görsele bakılmalı.

## Revizyon 43 (Fabrika–Şehir yolları ve kamyon konvoyu)
- **Yeni dosyalar:** `js/systems/Convoy.js`, `js/systems/RoadPath.js` (sunucu + istemci ortak). **Değişen:** `server/server.js` (konvoy kurulumu, tick, `roads` alanı), `server/economy.js` (HUD gelirine beklenen konvoy geliri), `server/roomSnapshot.js` (yedek bölümü `convoy`), `server/eventFilter.js` (`raider`), `js/systems/ClientWorld.js`, `js/scenes/GameScene.js`, `js/ui/BuildingArt.js` (`drawTruck`), `js/config.js` (Fabrika / Şehir açıklaması).
- **Ağ:** `world:snapshot` ve `world:stats` paketlerine isteğe bağlı `roads` alanı eklendi (yoksa eski istemci yok sayar); yeni olaylar `convoy:*`. Eski istemci bu olayları yok sayar (kamyon görünmez ama gelir sunucuda işler).
- **Yedek:** `convoy` bölümü eski yedeklerde yoksa boş başlar (geriye uyumlu); önceki sürüme dönmek güvenli (fazladan bölüm yok sayılır).
- **Denge sabitleri:** `CONVOY_CONFIG` (`js/systems/Convoy.js`): `capRate` (0,25), `maxLinksPerFactory` (3), `intervalMs` (20 sn), `cargoBase` / `cargoPerTile` / `cargoMax`, `srcShare` (0,7), `raidShare` (0,5), `maxTrucksTotal` (96). Konvoyu kapatmak için `maxLinksPerFactory: 0`.
- **Performans:** yol taraması 6 sn'de bir, tarama başına en çok 30 yeni A* hesabı (sonuçlar önbellekte); kararlı durumda tick maliyeti ihmal edilebilir.

## Revizyon 44 (bina devri, gemi modelleri, 380x150 harita)
- **Yeni dosya:** `js/ui/ShipArt.js` (istemci). **Değişen:** `js/systems/Map.js` (`MAP_WIDTH` 380, `MAP_HEIGHT` 150, `captureTile`), `js/systems/Combat.js` (fetihte bina devri, `endOnReached: false`), `js/systems/Trade.js` (savaş gemisi 60K, gümrük 0,50, limanla gemi devri, devriye planı), `js/systems/Construction.js`, `js/systems/AI.js` (spawn mesafeleri), `server/server.js` (`humanSpawnDistance` 18, zafer metni), `js/config.js` (`winConquestPercent` 60), istemci: `GameScene`, `HUD`, `Widgets`, `main.js`.
- **Ağ / yedek uyumluluğu:** harita boyutu değişti: **eski `rooms.json` yedekleri (240x95) yeni sürümle UYUMSUZDUR**, eski maçlar geri yüklenmez (sunucu logda `[yedek] oda geri yüklenemedi: harita boyutu uyumsuz` yazıp o odayı atlar, zararsızdır; yedekler zaten en çok 10 dk geçerlidir). Dağıtımdan önce sunucu ve istemci AYNI sürümde olmalı (eski istemci 240x95 varsayar ve yeni sunucuyla yanlış çizer): Render'da istemci sunucudan yayınlandığı için tek dağıtım yeterli; Capacitor / APK sürümünü de yenile.
- **Yeni olaylar:** `building:captured`, `warship:captured` (olay süzgecinde ilgili taraflara gider; eski istemci yok sayar).
- **Denge sabitleri:** `TRADE_CONFIG.warship.goldCost` (60000), `.tollRate` (0,5); `GAME_RULES.winConquestPercent` (60); `GAME.humanSpawnDistance` (18); `AI_BEHAVIOR.tribeSpawnMinDistance` (9) / `commanderSpawnMinDistance` (12); harita boyutu `MAP_WIDTH` / `MAP_HEIGHT`.
- **Performans (sentetik, 60 oyuncu slotu (boşlar AI Komutan) + 40 pasif kabile):** tick ort. ~1,7 ms (p99 ~8 ms), `rooms.json` ~108 KB, `world:snapshot` sahip dizisi 57 KB (eskiden 23 KB). İstemci harita dokuları 4 katman x 2280x900 px.

## Revizyon 45 (gemi müdahalesi, ekonomi / bomba dengesi, filo kozmetikleri)

- Sunucu davranışı: savaş gemisi çıkarma müdahalesi (`navalIntercept`, %70 kayıp, 15 sn bekleme), YÖRÜNGE bombası, yeni bomba fiyatları ve yığın çarpanları. Tek yapılandırma noktaları: `js/config.js` (BOMBS), `js/systems/Trade.js` (cargo / intercept), `js/systems/Combat.js`.
- Kozmetik veri: `wship` / `tship` / `lship` slotları (75 ürün) `js/data/catalogExt.js` + `js/data/cosmetics.js`. Mevcut hesaplarda sahiplik alanları geriye dönük uyumludur (yeni slotlar boş başlar).
- Kurulum değişmedi: `bash setup.sh`, ardından `npm install` ve `npm run build`.

## Revizyon 46 (eğitim, ipuçları, rehber)

- Yalnızca istemci değişti: `js/ui/Tutorial.js`, yeni `js/ui/Hints.js`, `js/data/howto.js`, HUD (MENÜ > REHBER), Ayarlar. Sunucu ve ağ protokolü AYNI; eski sunucuyla uyumludur.
- İpucu ve rehber durumu cihazda tutulur (`localStorage`: `vantage.hints.v1`, `vantage.howto.v1`); sunucuda yeni alan yok.
- Kurulum değişmedi: `bash setup.sh`, ardından `npm install` ve `npm run build`.

## Revizyon 47 (ticaret kuralı, eğitim bitiş kartı)

- Sunucuda küçük değişiklik: `js/config.js` içinde `TUTORIAL.matchMaxMinutes` 8 -> 5 ve yeni `TUTORIAL.endCardSeconds` (60); `js/systems/Trade.js` ticaret kuralı (istemci ile sunucu aynı dosyayı kullanır). Sunucuyu yeniden başlatın; ağ protokolü AYNI, yeni olay yok.
- İstemci: `js/ui/Tutorial.js` (bitiş kartı), `js/ui/Modal.js`, `js/ui/HUD.js` (`blocksMap`). Eski istemci yeni sunucuyla çalışır; yalnızca bitiş kartı görünmez.
- Kurulum değişmedi: `bash setup.sh`, ardından `npm install` ve `npm run build`.

## Revizyon 48 (Capacitor 8, geri tuşu, bot isimleri, Kurtarma Kodu)

- **Sunucu değişti:** `server/server.js` (yeni olaylar `account:recoveryCreate`, `account:recover`; bot isimleri), `server/database.js` (hesapta `recovery: {hash, at}`, `recoveryIndex`), `js/config.js` (olay adları), yeni `js/data/botNames.js`. **Render'da `NODE_VERSION` = 22** yapın (`engines.node >= 22`).
- **Veri / yedek:** `accounts.json` yeni isteğe bağlı alan `recovery` (eski kayıtlarda yok -> `null`; geriye uyumlu). Önceki sürüme dönmek güvenlidir (alan yok sayılır, kodlar çalışmaz). Kodun kendisi diske YAZILMAZ, yalnızca SHA-256 özeti.
- **Ağ:** eski istemci yeni olayları göndermez; eski sunucu yeni istemcinin kod isteğine yanıt vermez (istek zaman aşımına düşer ve "Sunucu yanıt vermedi" gösterilir): sunucu ve istemciyi birlikte dağıtın (Render'da tek dağıtım).
- **Güvenlik ayarları:** `server/server.js` `EVENT_LIMITS`: `ACCOUNT_RECOVER` bağlantı başına 6 / dk, `ACCOUNT_RECOVERY_CREATE` hesap başına 5 / dk; yanlış kod IP hata sayacına yazılır (`GUARD.failedAuthLimit` 30 / 10 dk, ban 5 dk). Kod uzunluğu / alfabe: `server/database.js` `RECOVERY_LENGTH` / `RECOVERY_ALPHABET` (istemcide `js/systems/Auth.js` ile AYNI olmalı).
- **Mağaza notu:** Kurtarma Kodu bir hesap giriş yöntemidir; Apple için "Hesabı Sil" zaten var (kod da silinir). Gizlilik metnine "Kurtarma Kodu yalnızca özet olarak saklanır" cümlesi eklenebilir.
- Kurulum: `bash setup.sh`, ardından `npm install` (Node 22) ve `npm run build`.
- **Eğitim zorunlu (R48):** `tutorial:skip` artık her zaman reddedilir; `TUTORIAL.maxAttempts` 5. Eski istemci ATLA'ya basarsa sunucu `not_allowed` döner, eğitim sürer. Sunucu ve istemciyi birlikte dağıtın.

## Revizyon 49 (Görsel Devrim, Kutzhy Games kimliği)

- **Yalnızca istemci değişti:** sunucu dosyaları, `js/config.js` ve veri biçimleri aynı; sunucuyu yeniden dağıtmak GEREKMEZ. Eski sunucu yeni istemciyle sorunsuz çalışır (yeni ağ olayı yok).
- **Yeni dosyalar:** `js/scenes/SplashScene.js`, `js/ui/KutzhyLogo.js`, `js/ui/WarRoomLayer.js`, `js/ui/BuildingFx.js`, `js/ui/Vitrin.js` (hepsi `setup.sh` ile yazılır). Harici görsel / yazı tipi / paket eklenmedi; `npm install` farkı yok.
- **Açılış:** her soğuk başlatmada ~3 sn Kutzhy Games ekranı (600 ms sonra dokunarak atlanır). Stüdyo sesi `AudioManager` içinde sentezlenir (ses dosyası yok).
- **Performans ayarı (sorun olursa):** bina animasyonları `js/ui/BuildingFx.js` `fxLevel()` (Yüksek 24 bina / 90 ms, Orta 10 / 160 ms, Düşük ve hareket azaltma kapalı); radar `js/ui/WarRoomLayer.js` (`REDRAW_MS`).
- **Mağaza notu:** logo ve madalyalar kodla çizilir; kullanıcıya gösterilen telif / marka içeriği yok. "Kutzhy Games" adı için marka / alan adı denetimi yapılmadı (karar kullanıcıda).

## Revizyon 50 (Ciddi Askeri Tema restore)

- **Yalnızca istemci değişti:** sunucu, `js/config.js` ve veri biçimleri aynı; sunucuyu yeniden dağıtmak GEREKMEZ.
- **Silinen dosya:** `js/ui/Vitrin.js` (R49'da eklenmişti). `setup.sh` başında `rm -f js/ui/Vitrin.js` çalıştırır; mevcut proje klasöründeki eski kopya otomatik silinir (hiçbir yerden içe aktarılmıyor).
- **Yeni dosya yok**, paket / yazı tipi / görsel eklenmedi; `npm install` farkı yok.
- **Performans ayarı:** bina animasyonları `js/ui/BuildingFx.js` `fxLevel()` (Yüksek 24 bina / 140 ms, Orta 10 / 220 ms); radar `WarRoomLayer.js` (`SWEEP_MS` 14 sn, `REDRAW_MS`). Bina karartması: `GameScene.js` `ART_TINT`.
- **Madalya renkleri:** `js/ui/Icons.js` `MEDAL_METAL` (yalnızca istemci). Sunucu / `config.js` lig renkleri değişmedi.

## Revizyon 51 (görsel denetim rötuşları)

- **Yalnızca istemci değişti:** sunucu, `js/config.js` ve veri biçimleri aynı; sunucuyu yeniden dağıtmak GEREKMEZ. Yeni dosya yok, `npm install` farkı yok.
- **Ayar noktaları (cihazda deneyip gerekirse oynayın):** bina efekt boyutu / alfa / dünya pikseli tabanı `js/ui/BuildingFx.js` (`WORLD_MIN`, `smokePuffs`, `_factory` / `_city`); basma süreleri ve derinliği `js/ui/Widgets.js` (`PRESS_MIN_MS` 90, `PRESS_MAX_MS` 2000, `PRESS_DY` 3); en küçük yazı `js/ui/Theme.js` (`MIN_TEXT_PX` 11); prestij nefesi `js/scenes/StoreScene.js` (`PRESTIGE_BREATH_S` 3.5); intro gövde tonu `js/utils/AudioManager.js` (`'studio'`).

## Revizyon 52 (Güç modu / Akıllı Pil Tasarrufu)

- Ayarlar > Performans > GÜÇ MODU: DENGELİ iken kalite/FPS satırları serbest; PİL TASARRUFU seçilince kalite DÜŞÜK, FPS 30 olarak kilitlenir (soluk), müzik susar, binalar animasyonsuz olur; sadece buton sesi, füze uyarısı ve alarm duyulur.
- DENGELİ'ye dönünce önceki kalite/FPS seçimi otomatik geri gelmeli (kayıtlı değer hiç değişmez).
- YÜKSEK PERFORMANS: kalite YÜKSEK, FPS en az 60. Cihaz ısınırsa ısı koruması yine kademe düşürebilir.
- Telefonda kontrol: pil tasarrufunda müzik kapanıyor mu, bina dumanı duruyor mu, mod geçişinde ses seviyesi çubukları aynı mı.


## Revizyon 53 (kalıcı veri uyarısı)
Eğitimin "tekrar açılması" şikâyetinin olası kök nedeni: Render ücretsiz katmanında disk geçicidir, yeniden başlatmada `accounts.json` silinir ve eğitim bayrağı kaybolur. Çözüm: kalıcı disk bağlayıp `VANTAGE_DATA_DIR` ile o yola işaret etmek. İstemci artık eğitimi bitirdiğini cihazda tutar ve sunucuya bildirir (aynı cihazda telafi eder), ancak hesapların kalıcılığı yine sunucu diskine bağlıdır.

## Revizyon 57 (eğitim sistemi)
- **Sunucu ve istemci birlikte dağıtılmalı.** Yeni: `tutorial:complete` yükünde `reward { tokens, xp }`; `tutorial:skip` artık kabul edilir (bayrak kapanır, ödül yok); `lobby:join` yükünde isteğe bağlı `tutorialReplay` ("Eğitimi Tekrarla", ödülsüz). Eski istemci Atla'ya basamaz, ödülü yine görür.
- **Ödül kasma:** eğitimi bitirene tek seferlik +10 Jeton, +50 XP verilir (R28-R48'deki "eğitim ödül vermez" notu geçersiz). Yeni hesap açarak kasma yolu artık küçük de olsa vardır; IP başına yeni hesap sınırını (`VANTAGE_ACCOUNTS_PER_IP`) açık tutun. Miktarlar `js/config.js` içinde `TUTORIAL.rewardTokens` / `rewardXp`.
- Eğitim maçı tavanı 8 dk; botlar tamamen pasif ve zayıf. Veri biçimi aynı, eski kayıtlar bozulmaz.

## Revizyon 58 (ana menü)
- Sunucu / IAP ürünleri DEĞİŞMEDİ. Banner kaldırıldı: AdMob banner birimi artık gerekmiyor (ödüllü reklam birimi yeter).
- Mağaza metinlerinden "banner yok" ifadesi çıkarıldı; Destekçi Paketi'nin fiyatı / içeriği aynı kaldı.
- Android geri tuşu: ana menüde ilk basış uyarı, ikinci basış (2 sn içinde) çıkış. Gerçek cihazda denenmedi.

## Revizyon 86 (Canlı Operasyonlar: kill switch, bakım, en düşük sürüm)
Hepsi ORTAM DEĞİŞKENİDİR (yönetici komutu / ucu yok). **ANLIK DEĞİL:** "deploy'dan hızlı ve kodsuz"dur. Render'da ortam değişkeni değiştirmek servisi YENİDEN BAŞLATIR; kalıcı disk yoksa odalar ve hesaplar silinir (Bölüm 15 bilinen riski). Bu yüzden önce kalıcı disk, sonra bu anahtarlar.
| Değişken | Etki |
|---|---|
| `VANTAGE_FLAGS_OFF=ads,offers` | Virgülle kapatılacak özellikler: `offers` (gelir ürünleri + Arşiv), `ads` (ödüllü reklam), `ranked` (YENİ dereceli lobi), `shop` (Jeton mağazası + paket satın alma), `bombs` (YENİ bomba), `link` (hesap bağlama). Varsayılan: hepsi açık. Bilinmeyen ad yok sayılır ve açılışta uyarı yazılır. Kapalı özellik `feature_disabled` döner; devam eden maç ve havadaki bomba KESİLMEZ. |
| `VANTAGE_MAINTENANCE=1` | Yeni lobi, satın alma ve ödüllü reklam reddedilir. Giriş, hesap görüntüleme, hak edilmiş ödül toplama ve devam eden maçlar serbest. |
| `VANTAGE_MAINTENANCE_MSG` | Oyuncuya gösterilen düz metin (en çok 120 karakter; `<` `>` ve satır sonları atılır). Boşsa varsayılan metin. |
| `VANTAGE_MIN_CLIENT_VERSION=1.0.1` | Bundan eski (ya da sürüm göndermeyen) istemci "GÜNCELLEME GEREKLİ" kartı alır, hesap açılmaz. **Varsayılan BOŞ: kimse engellenmez.** Geçersiz değer yok sayılır (yanlış yazım kimseyi kilitlemez). |
- **Sezon 1 başlangıcı yayın tarihine hizalandı mı?** Yayın tarihi netleşince `VANTAGE_SEASON_EPOCH_YEAR/QUARTER` ayarlanacak.
- Kart metninde mağaza bağlantısı YOKTUR; oyuncu mağazadan elle günceller.

## AdMob TEST reklamları (Revizyon 99) – telefonda denemek için
Google'ın örnek (test) kimlikleri koda GÖMÜLÜDÜR; hesap / kayıt gerekmez, reklamlarda "Test Ad" etiketi görünür, tıklamak güvenlidir.
1. `npm install` (artık `@capacitor-community/admob` bağımlılığı var) -> `npx cap add android` (ilk seferde) -> `npm run cap:sync`.
   `cap:sync` sonunda `scripts/admobNative.mjs` çalışır: Android `AndroidManifest.xml` ve iOS `Info.plist` içine Google ÖRNEK uygulama kimliğini (+ iOS için SKAdNetwork ve izleme açıklaması) yazar. Betik tekrar çalıştırılabilir.
2. Android Studio'dan telefona yükleyin. Menüde ilk açılışta (AB / ABD eyaletlerinde) rıza formu çıkabilir; sonra:
   - Mağaza > JETON > REKLAM İZLE: Google test ödüllü reklamı; bitince +5 Jeton.
   - Geçiş reklamı: ilk 3 maç reklamsız; 4. maçtan sonra (oturumun ilk 90 sn'sinden sonra) sonuç ekranında ~4 sn ya da menüye dönünce ~1 sn sonra; sonra her 3 maçta 1, oturumda en çok 4.
3. Tarayıcıda (`npm run dev`) gerçek AdMob yoktur: sahte test penceresi kullanılır (bu normaldir).
4. Kendi kodlarınıza geçiş: AdMob'da uygulama + ödüllü + geçiş birimlerini açın; `.env.production` içine `VITE_ADMOB_ANDROID_REWARDED / _INTERSTITIAL`, `VITE_ADMOB_IOS_...`, `ADMOB_ANDROID_APP_ID`, `ADMOB_IOS_APP_ID` ve `VITE_ADMOB_LIVE=1` yazın, `npm run cap:sync`. `VITE_ADMOB_LIVE=1` iken uygulama kimliği verilmezse betik hata verir (kazara örnek kimlikle canlıya çıkılmaz). Ödüllü birimde SSV'yi açmayı unutmayın (aşağıdaki bölüm).
5. Test birimleri: Android ödüllü `ca-app-pub-3940256099942544/5224354917`, geçiş `.../1033173712`; iOS ödüllü `.../1712485313`, geçiş `.../4411468910`. Örnek uygulama kimlikleri: Android `ca-app-pub-3940256099942544~3347511713`, iOS `~1458002511`.

## AdMob (Revizyon 92) – yayın öncesi kurulum
1. `@capacitor-community/admob` package.json'da (R99); `npm install` + `npx cap sync`. Android: AndroidManifest `com.google.android.gms.ads.APPLICATION_ID`; iOS: Info.plist `GADApplicationIdentifier`, `NSUserTrackingUsageDescription`, SKAdNetwork kimlikleri. Android ve iOS için AYRI AdMob uygulama kimlikleri.
2. AdMob konsolu: ödüllü + geçiş reklam birimleri; "Gizlilik ve mesajlaşma": AB düzenlemeleri mesajı + ABD eyalet mesajı + iOS IDFA açıklaması; ödüllü birimde SSV açık, geri çağrı URL'si `https://<alan-adı>/ssv/admob`.
3. Sunucu ortamı: `VANTAGE_SSV=1`. Derleme ortamı: `VITE_ADMOB_ANDROID_REWARDED/INTERSTITIAL`, `VITE_ADMOB_IOS_REWARDED/INTERSTITIAL`, canlıya geçerken `VITE_ADMOB_LIVE=1`. Geliştirmede Google TEST birimleri kullanılır.
4. Yaş kapısı KAPALI (js/systems/AgeGate.js AGE_GATE.enabled). Play Console hedef kitle: yalnızca 13+ (Families DEĞİL). App Store yaş derecesi soruları askeri şiddete göre doldurulur.
5. Kill switch: `VANTAGE_FLAGS_OFF=ads` ödüllü talebi kapatır; istemci geçiş reklamını da durdurur.

## Yazı tipleri oyunun içinde (Revizyon 91, @fontsource)

Rajdhani (500/600/700) ve Black Ops One (400) artık Google Fonts CDN'inden değil, `@fontsource/rajdhani` ve `@fontsource/black-ops-one` npm paketlerinden gelir (SIL OFL 1.1; gömmeye izin verir). `js/fonts.js` yalnızca `latin` ve `latin-ext` alt kümelerini içe aktarır (Ç Ö Ü ı = latin; Ğ İ Ş = latin-ext; devanagari yok); Vite bunları `dist/assets` altına özet adlarıyla yazar. Sunucu `assets/` klasörünü zaten 1 yıl önbelleğe alır.

1. **`npm install` gerekir** (yeni iki bağımlılık). Yapılmazsa `vite build` "Failed to resolve import @fontsource/..." ile durur (R99'daki AdMob eklentisiyle aynı durum).
2. `npm run build` sonunda `verifyBuild` iki şeyi denetler: `dist/` içinde `fonts.googleapis.com` / `fonts.gstatic.com` kalıntısı YOK ve 8 yazı tipi dosyası (`rajdhani-latin-500-normal-*.woff2`, `rajdhani-latin-ext-500-...` vb. + `black-ops-one-latin-400-...`, `black-ops-one-latin-ext-400-...`) VAR.
3. **İlk kurulumda doğrulanacak (bu ortamda npm kapalı, denenemedi):** paket içindeki CSS dosya adları (`latin-500.css`, `latin-ext-500.css`, `latin-400.css`...) ve woff2 dosya adları. Hata alırsan `ls node_modules/@fontsource/rajdhani/` çıktısını gönder; `js/fonts.js` ve `verifyBuild` adları buna göre ayarlanır.
4. Kontrol: `npm run build` TAMAM yazmalı; tarayıcıda Ağ sekmesinde `fonts.googleapis.com` isteği görünmemeli; Android'de uçak modunda başlıklar stencil yazı ile açılmalı.

## Revizyon E / F (harita 600x240, Voronoi başlangıç, kod temizliği)
- **Harita 600x240** (144.000 karo): `rooms.json` yedekleri 380x150 (ve eski 240x95) sürümle UYUMSUZDUR; sunucu logda `[yedek] oda geri yüklenemedi: harita boyutu uyumsuz` yazıp o odayı atlar (zararsız, yedekler en çok 10 dk geçerli). Sunucu ve istemci AYNI sürümde olmalıdır. Bir maçın yedeği ~227 KB (eskiden ~90 KB).
- **Yeni dosya:** `js/systems/spawnLayout.js` (Voronoi/Lloyd başlangıç dağılımı). **Silinen:** `js/ui/AuthArt.js`, `js/ui/TitleWorld.js` (kullanılmıyordu).
