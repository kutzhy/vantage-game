# VANTAGE: World PvP — Bilgisayarda Çalıştırma ve Test Rehberi

## 1) Kurulum ve çalıştırma (sırasıyla)

```bash
# 1. Proje klasörüne gir
cd vantage

# 2. Bağımlılıkları kur (Node 18+ gerekir)
npm install

# 3. İstemci ayar dosyasını oluştur (yalnızca ilk kez)
cp .env.example .env.development

# 4. TERMİNAL 1 — oyun sunucusu (port 3000)
#    Test için lobi geri sayımını 5 sn'ye indirmek istersen:
LOBBY_COUNTDOWN_SECONDS=5 npm run server

# 5. TERMİNAL 2 — istemci (Vite, varsayılan http://localhost:5173)
npm run dev
```

Tek komut alternatifi: `npm run dev:all` (sunucu + istemci birlikte, nodemon ile).
Windows PowerShell'de env değişkeni için: `$env:LOBBY_COUNTDOWN_SECONDS=5; npm run server`

Çok oyunculu test: aynı adresi **birden fazla sekmede** aç (her sekme ayrı oyuncu; gizli pencere ayrı hesap verir).

Hesap/cüzdan verisi `server/data/accounts.json` içinde tutulur (`VANTAGE_DATA_DIR` ile değişir).
Test satın alması yalnızca geliştirmede (üretim DEĞİLKEN) çalışır. Revizyon 40'tan beri üretimde (`NODE_ENV=production` ya da Render) `ALLOW_TEST_PURCHASES=1` verilse bile KAPALIDIR (yok sayılır).

## 2) Test sırasında kontrol edilecek kritik noktalar

**Bomba**
- [ ] "BOMBA AT" sonrası düğme atılan bombanın süresinden (Napalm 10 sn … Hidrojen 45 sn) geri sayar, altında dolan çubuk görünür. Bu sayaç TÜM bombalar için ortak kilittir.
- [ ] Bekleme bitmeden tıklayınca "Bomba N sn sonra hazır" uyarısı çıkar, sunucuya istek gitmez.
- [ ] 3 füze havadayken düğme "FÜZE 3/3" olur, "FÜZE 3/3 YOLDA" yazısı yanıp söner.
- [ ] Silo yokken bomba menüsü açılmaz; Hidrojen'de ekran sarsılır.

**Ekonomi / cüzdan (hile testi)**
- [ ] Altın ve gelir/dk sunucu değerine yumuşakça yaklaşır; fabrika/liman gelir artırır.
- [ ] Tarayıcı konsolunda localStorage'daki jeton değerini büyütmeyi dene → sunucu yok saymalı, Jeton değişmemeli.
- [ ] Reklam ödülü: 5 sn'den hızlı tekrar ve günlük sınır sunucuda reddedilmeli.

**Bağlantı kopması**
- [ ] Maç sırasında sekmeyi kapat, **30 sn içinde** yeniden aç → aynı oyuncu olarak devam etmeli.
- [ ] 30 sn'den sonra açarsan yapay zekâ devralmış olur; geç dönüş yine de kontrolü geri almalı.
- [ ] "Ayrıl" ile çıkılırsa yapay zekâ hemen devralır, geri dönüş olmaz.

**Maç sonu / menü**
- [ ] Bitiş ekranında "YENİDEN OYNA" ve "ANA MENÜYE DÖN" görünür.
- [ ] Menüye dönünce Jeton ve XP/rütbe güncellenir; hemen yeni lobiye girilebilir.
- [ ] Maç < 60 sn veya erken ayrılma: XP verilmez (beklenen).

**Bellek (10 maç)**
- [ ] Chrome DevTools → Memory → Heap snapshot: 1. maç öncesi, 5. ve 10. maç sonrası menüde al.
- [ ] Toplam boyut her maçta artmamalı (küçük dalgalanma normal); "Detached" DOM/canvas birikmemeli.
- [ ] Performance monitor'da "JS event listeners" sayısı menüye her dönüşte aynı seviyeye inmeli.

**Genel**
- [ ] Sunucu konsolunda hata/uyarı birikimi yok; sunucuyu Ctrl+C ile kapatınca hesaplar kaydedilir.
- [ ] Farklı pencere boyutlarında (yatay telefon, 640x360 … 1280x720) HUD taşmıyor.

## 3) Premium cila: göz ve kulakla kontrol listesi

**Müzik ve ses**
- [ ] İlk dokunuştan sonra menüde **askeri marş** başlar (savaş davulu + marş trampeti + tuba + boru/korno çağrısı, ~98 BPM); tarayıcı ilk dokunuşa kadar sesi kilitler.
- [ ] Saldırı / bomba oldukça timpani, zil ve alt oktav borular açılır, tempo ~128 BPM'e çıkar; sakinleşince kendiliğinden hafif marşa döner.
- [ ] Ani Ölüm'de tempo ~144 BPM, gerilim katmanı (yükselen ıslık, kalp atışı) devreye girer.
- [ ] Büyük patlamada müzik bir an kısılır ("duck") sonra geri gelir.
- [ ] Menüde "SES" ve oyunda "MÜZ" düğmesi paneli açar: MÜZİK ve EFEKT kaydırıcıları ayrı çalışır, değerler yeniden açınca hatırlanır.
- [ ] Sekme arka plana geçince ses durur (pil tasarrufu).

**Harita ve efektler**
- [ ] Kıyıda köpük/parıltı nefes alır; karanın suya bakan kenarlarında hafif iç gölge görünür.
- [ ] Farklı sahiplerin arasında ince, parlak sınır çizgisi; sahiplik değişince değişimin ortasından halka yayılır.
- [ ] Seçili karo nabız gibi atar, köşe işaretleri görünür.
- [ ] Saldırı başlatınca kaynaktan hedefe akan ok çıkar (benim saldırım mavi, bana gelen kırmızı).
- [ ] Bomba: hedefe kesik çizgili iz + hedefte uyarı halkası; patlamada şok dalgası, duman, yanık krater.
- [ ] SAM önlemesi: cam mavisi altıgen kalkan + "ENGELLENDİ"; füze o anda kaybolur.
- [ ] Bana füze gelirken kırmızı kenar parlaması ve "FÜZE GELİYOR! Ns" başlığı; isabette kısa kırmızı flaş.

**Titreşim ve geçişler (telefonda)**
- [ ] Bomba isabeti güçlü, fetih hafif titreşim; ihanet ve elenmede farklı kalıp. Ses panelinden kapatılabilir.
- [ ] Menü ↔ Oyun ↔ Mağaza geçişlerinde yumuşak solma; butonlara basınca kısa küçülme animasyonu.
- [ ] Masaüstü tarayıcıda titreşim olmaması normaldir (yalnızca Android Chrome ve yerel uygulama).

## Revizyon 1 (Cephe dalgası, krater, çok karolu bina, sürükle-bırak)

1. **Cephe dalgası:** Bir düşman / sahipsiz karoya dokun, yüzdeyi seç, SALDIR / GENİŞLE'ye bas. Askerler hedefe doğru
   sivrilen bir cephe olarak ilerler; hedef karo alınınca küçük bir pekiştirme turu yapılır ve saldırı biter.
   Karo seçmeden (yön olmadan) açılan saldırılar her yöne eşit dalga yapar.
2. **Bomba krateri:** Bomba patlayınca vurulan sahipsiz alan kararır (çatlak işaretleri). Süreler (Revizyon 4 ile güncel): Napalm 25 sn,
   Kimyasal 30 sn, Nükleer 45 sn, Hidrojen 60 sn. Bu sürede o karolar fethedilemez, inşa edilemez;
   karoya dokunursan panelde "HARABE" ve kalan süre yazar.
3. **Çok karolu bina:** Füze Silosu 5x5, Şehir 3x3, SAM 3x3, Fabrika / Liman / Savunma Karakolu 2x2.
   Başlangıç bölgesi artık yarıçap 4 (5x5 silo sığar). Binanın herhangi bir karosu fethedilirse bina yıkılır.
4. **Sürükle & bırak:** Sağ alttaki İNŞA düğmesi menüyü açar (karo seçmek gerekmez). Bir karta basılı tutup
   haritaya sürükle: hayalet kaplama alanı yeşil (uygun) / kırmızı (engelli) görünür, bırakınca inşa edilir.
   Menü, üst veya alt çubuk üzerinde bırakmak iptal eder. Dokunmatikte hayalet parmağın 56 px üstünde durur;
   ekran kenarına yaklaşınca harita kayar.

Testler: `t3` (sunucu), `t4`/`t5` (istemci), `t6` (Map + Combat birim testleri), `t7` (60 AI simülasyonu).

## Revizyon 2 (Neon HUD, askeri marş, AYRIL, mağaza düzeltmesi, Ranked)

**1) Neon Cam (Glassmorphism) arayüz**
- [ ] Tüm paneller yarı saydam koyu cam + neon kenar ışıması + askeri köşe işaretleri; üst çubukta ikonlu kutular
      (🪖 ASKER, 🪙 ALTIN, 💎 JETON, 🌍 FETİH), altta cam "dock" şeridi.
- [ ] İNŞA menüsünde 6 ikonlu kart (🏰 Şehir, 🚀 Silo, 🛡️ SAM ...) bina renginde neon halesiyle; altın yetmeyen kart soluk.
- [ ] Menü, mağaza, ses paneli, lobi, maç sonu ve onay pencereleri aynı cam dilinde.
- [ ] 640x360 … 1280x720 arasında üst çubuk kutuları ve sağ düğmeler (MÜZ, SES, AYRIL) üst üste binmiyor
      (dar ekranda JETON kutusu otomatik gizlenir).

**2) Askeri müzik**
- [ ] Menüde ve maçta sakin ambient yok; davul + trampet + boru marşı çalar, savaş yoğunluğuyla güçlenir (bkz. Bölüm 3).

**3) AYRIL (maçtan çıkış)**
- [ ] Maç sırasında sağ üstte kırmızı **AYRIL** düğmesi; basınca onay penceresi (DEVAM ET / AYRIL). Masaüstünde Esc de açar.
- [ ] Onay penceresi açıkken harita dokunmaları engellenir. DEVAM ET maçı olduğu gibi sürdürür.
- [ ] AYRIL → sunucudan temiz ayrılır (yerine Aktif AI Komutan geçer), ana menüye döner; hemen yeni lobiye girilebilir.
- [ ] Lobide de "LOBİDEN ÇIK" düğmesi var (ceza yok).

**4) Mağaza / bayrak**
- [ ] Mağaza açılınca cüzdan sunucudan yenilenir (başka cihazda alınan bayraklar görünür).
- [ ] Bayrak kuşanma sunucu onayıyla tamamlanır; reddedilirse eski bayrak geri gelir ve uyarı çıkar (artık sahte "kuşanıldı" yok).
- [ ] Satın alınan bayrak anında "KUŞANILDI" olur, jeton hemen düşer; ana menü profil kartı ve lobide bayrak görünür.
- [ ] Maç içinde haritadaki isim etiketinin üstünde herkesin kuşandığı bayrak görünür.

**5) Ranked**
- [ ] Menüde **RANKED** düğmesi Seviye 10'dan önce 🔒 kilitli (dokununca kaç seviye kaldığını söyler).
      Seviye 10 = 1.297 XP (Revizyon 25'te eğri yeniden ayarlandı; önceki sürümlerde 680 → 1.142): orta bir oyuncu için ~7 maç (maç başına ~200 XP: katılım + süre + toprak + zafer bonusu). Ranked bir kez açılınca KALICIDIR (Revizyon 25).
- [ ] Ranked lobisi ayrıdır (başlık "⚔️ RANKED LOBİ"); normal oyuncular ranked lobisine karışmaz.
- [ ] 60 kişilik FFA sonucu: **1. +50 LP · ilk 10 +20 LP · son 20 (41-60.) −15 LP · ortadakiler 0**. Maç sonu ekranı sıralamayı,
      LP farkını, terfi/düşüş satırını ve LP çubuğunu gösterir. LP 0'ın altına inmez.
- [ ] Rütbeler (her biri 3 kademe, III → II → I, kademe başı 100 LP): Er, Çavuş, Teğmen, Yüzbaşı, Binbaşı, Albay,
      Tuğgeneral, Orgeneral, **Mareşal** (2400 LP). Mareşal I'den sonra LP sınırsız artar.
- [ ] Elenmeden AYRIL → anında −15 LP (onay penceresi bunu uyarır). Elendikten sonra AYRIL → sıralamana göre LP işlenir.
- [ ] **Mareşal** oyuncunun ismi alevli çerçeveyle görünür: ana menü profil kartı, lobi listesi ve haritadaki isim etiketi.
      (Hızlı deneme: `server/data/accounts.json` içinde hesabın `xp` değerini 700, `lp` değerini 2400 yap, sunucuyu kapat → aç.)

Testler: `t3` (sunucu), `t4`/`t5`/`t9` (istemci: HUD, ses, menü, mağaza), `t6` (Map + Combat), `t7` (60 AI simülasyonu),
`t8` (Ranked: seviye kilidi, lig hesabı, sıralama, LP, terk cezası).

## Revizyon 3 (çift dokunuş, düşman kartı, haritada kimlik, yeni kozmetikler)

**1) Çift dokunuş**
- [ ] Boş (sahipsiz) karaya **1 kez** dokun: kart açılır ("👆👆 2 kez dokun: OTOMATİK GENİŞLEME" ipucu), eylem yok.
- [ ] Aynı yere **hızlıca 2 kez** dokun: seçili saldırı gücüyle genişleme başlar; sağ üstte kırmızı **⏹ OTO GENİŞLEME** çipi çıkar.
      Genişleme bitince (sınırda boş toprak kalmayınca) kendiliğinden durur ve "Genişlenecek boş toprak kalmadı." der.
- [ ] Düşman toprağına 1 kez dokun: **oyuncu kartı** (amblem/rütbe rozeti, isim, rütbe, bayrak, asker ve karo sayısı, SALDIR / İTTİFAK TEKLİF ET).
- [ ] Düşmana 2 kez dokun: **OTOMATİK SALDIRI** başlar. Saldırı biter bitmez aynı hedefe yenisi gönderilir; asker azsa bekler (spam yok).
- [ ] Otomatik mod şu durumlarda kendiliğinden durur: hedef elendi · ittifak kuruldu · sınır kalmadı · sen elendin · maç bitti.
      Çip'e dokunmak da durdurur. Kendi toprağına / harabeye çift dokunmak bir şey yapmaz.
- [ ] Yavaş ikinci dokunuş (0,34 sn'den geç) eskisi gibi seçimi kaldırır. Çift dokunuş sırasında kamera kaymaz.

**2) Haritada kimlik plakası (oyun boyunca)**
- [ ] Her oyuncunun toprağında koyu cam plaka: **rütbe satırı** (Ranked'e girdiyse lig, ör. "🥉 Çavuş II"; girmediyse seviye rütbesi),
      solda **amblem** (yoksa rütbe simgesi), isim + asker sayısı, üstte bayrak.
- [ ] Kendi toprağın, sınır komşuların ve seçtiğin düşman küçük de olsa etiketli kalır (rakip kim belli olsun).
- [ ] Mareşal: alevli çerçeve + turuncu isim (öncekiyle aynı). Satın alınan çerçeve Mareşal'de alevin altında kalır.

**3) Yeni kozmetikler (mağaza: AMBLEM · ÇERÇEVE · SINIR · İZ sekmeleri)**
- [ ] AMBLEM (26): isim yanında logo rozeti; düşman kartında ve lobi listesinde de görünür.
- [ ] ÇERÇEVE (10): Çelik, Neon Hat, Altın Kuşak, Buz, Zehir, Kraliyet, Kan, Fırtına, Defne, Plazma — isim plakasını saran animasyonlu çerçeve
      (kartlar mağazada canlı önizleme oynatır).
- [ ] SINIR (8): toprağının sınır çizgisinin rengi/parıltısı (herkes kendi renginde görür).
- [ ] İZ (7): saldırı okunun ve fetih dalgasının rengi. Bana yönelen saldırıda ok kırmızı tehlike hâlesi taşır.
- [ ] Fiyat nadirliğe göre: Yaygın 60 · Nadir 120 · Destansı 250 · Efsanevi 500 Jeton. Satın alınan hemen kuşanılır;
      karta tekrar dokunmak çıkarır / kuşandırır. Hiçbiri oyun gücünü etkilemez.
- [ ] Lig kilitli ürünler (Ranked ile açılır): Gazi Madalyası (Teğmen), Defne Çelengi (Binbaşı), Alev Hattı (Tuğgeneral), Mareşal İzi (Mareşal).
      Kilitliyken kartta "🔒 Ranked: ..." yazar, satın alınamaz (sunucu da reddeder).
- [ ] İki cihazda aynı hesapla: birinde alınan kozmetik diğerinde mağaza açılınca görünür.

Testler: `t4` (HUD/GameScene: çift dokunuş, otomatik mod, plaka, kart), `t9` (mağaza sekmeleri, satın alma/kuşanma),
`t10` (sunucu: katalog, satın alma, lig kilidi, kuşanma, lobi dağıtımı), diğerleri öncekiyle aynı.

## Revizyon 4 — 1. Aşama (Ekonomi ve Denge)

**1) 22 dakika sınırı (Ranked; normal modda 15 dk, bkz. Revizyon 8)**
- [ ] Maç 22:00'de anında biter; en çok karoya sahip hayattaki komutan kazanır (eşitlikte asker, sonra düşük numara). Bitiş metni: "Süre doldu: en çok toprağa sahip komutan kazandı."
- [ ] Ani Ölüm 15. dakikada başlar ve 22'ye kadar sürer: asker ×2, altın ×1,5 (eskiden ×2).
- [ ] %80 fetih hâlâ maçı erken bitirir.

**2) Ekonomi**
- [ ] Başlangıç altını 60K, taban gelir 4K/dk, karo başına 80/dk. 400 karodan sonra fazla karolar yarı oranla (40/dk) sayılır.
- [ ] Fabrika +15K/dk, Liman +20K/dk. Fetih altını: sahipsiz karo 20, düşman karosu 150.
- [ ] İlk 3 dakikada gelir ~25-30K/dk civarıdır (patlama yok); 10. dakikada 50-75K/dk'ya ulaşılır, para sıkıntısı çekilmez.

**3) Bina Fiyat Merdiveni** (aynı türden her bina bir sonrakini pahalandırır; bina kaybedince fiyat geri düşer)
| Bina | 1. | 2. | 3. | Adım |
|---|---|---|---|---|
| Fabrika | 55K | 77K | 108K | +%40 |
| Liman | 80K | 112K | 157K | +%40 |
| Şehir | 65K | 81K | 102K | +%25 |
| SAM | 75K | 94K | 117K | +%25 |
| Savunma Karakolu | 30K | 35K | 40K | +%15 |
| Füze Silosu | 100K | 150K | 225K | +%50 |
- [ ] İNŞA menüsündeki kartlar ve sürüklerken çıkan başlık sıradaki GÜNCEL fiyatı gösterir; altın yetmiyorsa kart soluk kalır.
- [ ] Sunucu fiyatı kendisi hesaplar; istemci eski fiyatı gösterse bile sunucu doğru tutarı keser (cevapta `cost` döner).
- [ ] Yapay zekâ: en fazla 4 Şehir, 1 Liman, 6 Karakol kurar ve fiyat merdivenine uyar.

**4) Bombalar**
| Bomba | Altın | Jeton | Yarıçap | Öldürme | Bekleme | Harabe |
|---|---|---|---|---|---|---|
| Napalm | 22K | 75 | 3 | %10 | 10 sn | 25 sn |
| Kimyasal | 32K | 120 | 4 | %30 | 15 sn | 30 sn |
| Nükleer | 52K | 210 | 5 | %40 | 25 sn | 45 sn |
| Hidrojen | 75K | 450 | 6 | %40 | 45 sn | 60 sn |
- [ ] Bomba Kilidi: bir bomba atınca (tür fark etmez) o bombanın bekleme süresi dolana kadar hiçbir bomba atılamaz; sunucu `cooldown` döner.
- [ ] Aynı hedefi birden çok SAM koruyorsa en fazla 2 önleme zarı atılır (SAM yığmak bombayı %100 durdurmaz).
- [ ] Jeton ile atılan bomba Ranked'de de serbesttir; Jeton fiyatları değişmedi.

**5) (ESKİ, Revizyon 12'de kaldırıldı) Otomatik saldırı %35 tabanı**
- [x] KALDIRILDI: Ordun kapasitenin %35'inin altındaysa otomatik mod DURMAZ, bekler: "Asker toplanıyor: kapasitenin %35'ine ulaşınca otomatik mod sürer." (bir kez uyarılır).
- [ ] %35'e ulaşınca kendiliğinden devam eder; küçük orduyla sürekli tık israfı yoktur.

Testler: `t11` (fiyat/gelir/bomba kilidi/SAM/yapılandırma), `t12` (sunucu: işleyici fiyat tahsilatı, 22 dk bitişi),
`t4` (HUD fiyatları, bomba kilidi göstergesi, %35 tabanı), `t6` (nükleer harabe 45 sn).

## Revizyon 5 — Taktiksel Karanlık renk paleti

Tüm renkler tek dosyada: `js/ui/Theme.js` (arayüz) ve `js/config.js -> PLAYER_COLORS` (60 oyuncu rengi, sunucuyla ortak).

| Rol | Renk | Nerede |
|---|---|---|
| Arka plan / panel / kart | `#070B10` / `#0E151D` / `#141D28` | tüm sahneler |
| Ana metin / ikincil / sönük | `#E6EDF3` / `#8B9BB0` / `#56657A` | yazılar |
| Seçim ve bilgi (ana vurgu) | Buz mavisi `#38BDF8` | kenar çizgileri, etkin düğme, seçim |
| Altın, gelir, satın alma | Kehribar `#F5B83D` | altın, XP, mağaza |
| Asker, başarı | Yeşil `#3DDC97` | asker çubuğu, "iyi" düğmeler |
| Tehlike, düşman | Kırmızı `#F0524F` | uyarılar, düşman oku |
| Bomba, uyarı | Turuncu `#FF7A1A` | bomba çubuğu, fetih |
| Jeton, Ranked, özel | Mor `#A78BFA` | Ranked düğmesi / ürünleri |
| Derin su / sahipsiz kara / yayla | `#0A1622` / `#2A3340` / `#3A4351` | harita |
| Kabile toprağı | sönük gri-mor | pasif kabileler |

- [ ] Harita koyu ve sönük görünür (su neredeyse siyah-mavi, sahipsiz kara koyu arduvaz); oyuncu toprakları canlı renkle öne çıkar.
- [ ] Kendi toprağının sınır çizgisi HER ZAMAN açık buz mavisidir (slot rengin ne olursa olsun). Kendi "SINIR" kozmetiğin varsa o kazanır.
- [ ] Komşu iki oyuncunun rengi birbirinden net ayrışır (60 renk: doygunluk %68, 3 açıklık kademesi).
- [ ] Altın = kehribar, asker = yeşil, tehlike = kırmızı, bomba = turuncu, Jeton/Ranked = mor: aynı renk başka anlamda kullanılmaz.
- [ ] Menü, Mağaza ve HUD'da eski parlak camgöbeği neon kalmadı; kenarlar buz mavisi, zemin mavi-siyah.
- [ ] Metinler her panelde rahat okunur (ana metin / panel kontrastı 12:1'in üstünde).
- [ ] Android: açılış ekranı ve harita dışı boşluklar `#070B10`.

Testler: `t4` (kendi sınır rengi, düşman oku, Mareşal adı yeni renkleri doğrular), diğerleri öncekiyle aynı.


## Revizyon 6 — Kozmetik genişlemesi (201 ürün, 12 slot, 10 set)

Katalog tek dosyada: `js/data/cosmetics.js` (sunucu + istemci ortak). Görseller: `js/ui/CosmeticArt.js`, `js/ui/Effects.js`.

| Slot | Adet | Nerede görünür | Kimler görür |
|---|---|---|---|
| Amblem | 51 | isim yanı, düşman kartı, lobi | herkes |
| Çerçeve | 19 | isim etiketini saran animasyon | herkes |
| Sınır | 18 | toprak sınır çizgisi | herkes (kendi sınırın hep buz mavisi, sınır kozmetiğin varsa o) |
| Saldırı izi | 15 | saldırı oku + fetih dalgası | herkes |
| Toprak deseni | 10 | toprağın iç dokusu (en fazla %14 açma/koyulaştırma) | herkes |
| Bomba efekti | 12 | füze izi ve patlama çekirdeği/parçacıkları | herkes |
| Unvan | 41 | isim etiketinin altında, düşman kartı, lobi satırı | herkes |
| Bina teması | 8 | bina plakası ve parıltısı | herkes |
| Zafer teması | 6 | maç sonunda kazananın kutlaması | herkes |
| Elenme efekti | 6 | elenen oyuncunun son toprağında | herkes |
| Kart zemini | 8 | düşman kartı + lobi satırı arka planı | herkes |
| Harita teması | 7 | kendi ekranının arazi renkleri | YALNIZCA sen (ağa gönderilmez) |

**Üç edinme yolu:** Jeton ile satın al · KAZAN (37 ürün: maç / zafer / seviye / lig / Ranked zaferi / Destekçi Paketi; hesap durumundan otomatik açılır, satılmaz) · eski Ranked lig kilidi.

**Adil oyun kuralları (hiçbiri güç vermez):**
- Bomba tehlike diski ve halkaları ile bina simgeleri HER ZAMAN standarttır; kozmetik yalnızca füze gövdesi/izi, patlama çekirdeği ve enkaz rengini değiştirir.
- Toprak desenleri sınırları ve rengi örtmez (en fazla %14).
- Rastgele kutu YOK; her ürün doğrudan satın alınır ya da kazanılır.
- Harita teması başkalarına gösterilmez, böylece rakibin renkleri senin okunabilirliğini bozmaz.

**Mağaza:** İki seviyeli sekme. Üst satır: JETON · BAYRAK · KİMLİK · HARİTA · EFEKT · SETLER. Alt satır grubun sekmeleri (BAYRAK: ülkeler/tarihi/efsanevi; KİMLİK: amblem/unvan/çerçeve/kart; HARİTA: sınır/iz/desen/tema; EFEKT: bomba/bina/zafer/elenme). Grup son açık alt sekmeyi hatırlar.

**Setler (10):** Ejderha Hanedanı, Buzul Alayı, Siber Ordu, Altın İmparatorluk, Çöl Fırtınası, Gece Baskını, Deniz Kurdu, Volkan Lordu, Orman Avcısı, Kızıl Kartal. Fiyat = henüz sahip olmadığın parçaların %75'i (5'e yuvarlı); aynı parçaya iki kez para ödenmez; satın alınca tüm parçalar kuşanılır.

**Elle test listesi**
- [ ] Mağazada 6 üst sekme var; KİMLİK/HARİTA/EFEKT/BAYRAK grubunda alt sekme satırı görünür, JETON ve SETLER'de görünmez. Dar ekranda (640x360) yazılar taşmaz.
- [ ] Her yeni sekmede kartlar önizleme çizer (desen parseli, patlama kareleri, bina plakası, renk damlaları, kart zemini, mini harita). UNVAN kartı koyu etiketin altında unvanı rarity renginde gösterir.
- [ ] Kazanılacak ürün kartında mavi "🏅 20 maç oyna" gibi metin vardır; dokununca "… ile kazanılır." uyarısı çıkar, satın alma penceresi AÇILMAZ. Koşul sağlanınca kart "SAHİPSİN" olur, dokununca kuşanılır.
- [ ] Set kartı: ikon, ad, "x/y parça", parça kareleri (sahip olunan dolu), fiyat. Jeton azsa "Yetersiz Jeton → JETON AL"; yeterliyse onay penceresi tasarrufu gösterir. Satın alınca tüm parçalar kuşanılır ve kart "SET TAMAM" olur.
- [ ] Harita teması kuşanınca "Yalnızca sen görürsün." çıkar; maçta kendi arazin değişir, rakip ekranında DEĞİŞMEZ.
- [ ] Maçta rakibin deseni/bina teması/unvanı görünür; bomba atınca füze izi ve patlama çekirdeği kostüm rengindedir ama kırmızı tehlike diski ve halkaları standarttır.
- [ ] Rakip elenince son toprağında elenme efekti oynar (kostüm yoksa sade duman). Bitiş ekranı açılınca KAZANANIN zafer teması bir kez oynar (konfeti / yağmur / havai fişek / şimşek / alev / taç).
- [ ] Düşman kartında kart zemini + "· unvan"; lobi satırlarında kart zemini ve unvan.
- [ ] Sunucu: kazanılan ürün satın alınamaz (`earn_only`); bilinmeyen set `unknown_set`; set iki kez alınamaz (`already_owned`); Jeton azsa hiçbir şey düşmez.

Testler: `t13` (sunucu: katalog bütünlüğü, kazanma kuralları, set fiyatı/satın alma/kısmi sahiplik, `earn_only`, ağ yükünde harita temasının gizlenmesi), `t14` (Effects: 12 bomba + 6 elenme kostümü; HUD kart zemini, unvan, lobi, 6 zafer şekli), `t9` (mağaza: iki seviyeli sekme, yeni sekmeler, set, kazanılan ürün, 3 ekran boyutu), `t10` (fiyat tablosu), `t4` (yeni palet renkleri).

## Revizyon 7 — Mağaza fiyatlandırma turu (Jeton paketleri, Destekçi Paketi, ücretsiz Jeton, ödüllü reklam)

Tek gerçek kaynak: `js/config.js` (IAP, ADS, FREE_TOKENS, STORE_CONFIG). Sunucu ve istemci aynı değerleri okur.

**Jeton paketleri** (ilk alımda +%50 bonus; ID'ler Play Console / App Store Connect'te aynen açılmalı)

| Ürün ID | Fiyat | Jeton | Temel orana göre | İlk alımda |
|---|---|---|---|---|
| `tokens_120` | $0.99 | 120 | — | 180 |
| `tokens_700` | $4.99 | 700 | +%16 | 1.050 |
| `tokens_1500` | $9.99 | 1.500 | +%24 | 2.250 |
| `tokens_3300` | $19.99 | 3.300 | +%36 | 4.950 |
| `tokens_9000` | $49.99 | 9.000 | +%49 | 13.500 |
| `remove_ads` (Destekçi Paketi) | $2.99 (R58) | tüketilmez | — | — |

**Neden bu rakamlar**
- Basamaklar sektör standardı ($0.99 / 4.99 / 9.99 / 19.99 / 49.99). Büyük paket her zaman daha ucuz (Jeton/dolar yalnızca artar; test eder).
- $0.99 = 120 Jeton = tam olarak bir NADİR ürün (ya da iki yaygın): "tek şey için yaklaşık 1 dolar". Yaygın ürün ≈ $0.50, destansı ≈ $2, efsanevi ≈ $4 (temel oranla).
- En pahalı set (Gece Baskını 1.410) ≈ $9.99 paketi. Tüm katalog (35.240 Jeton) en büyük paketin 3,9 katı: kimse "her şeyi aldım" demez, ama tek bir istediğin şeye ulaşmak her zaman ucuzdur.
- Güç satmayız: kozmetik adil oyun kurallarına bağlı, rastgele kutu yok. Bomba Jetonla satılır ama aynı bombanın Altın yolu da vardır (1. Aşama).
- Mağaza komisyonu (%15 küçük geliştirici programı / %30) sonrası $0.99 paketi hâlâ pozitif. Bölgesel fiyat: Play Console / App Store "fiyat şablonu" ile ülke bazında otomatik (TL için elle yuvarlama gerekmez).

**Destekçi Paketi ($2.99 - R58'den beri, tek seferlik)**
- Ana menü banner reklamı kalkar.
- Her gün, reklam izlemeden +15 Jeton (günlük ödül toplanırken otomatik; 5 reklam x 3 Jeton eşdeğeri).
- Günün ilk 3 maçında XP x2 (otomatik).
- Özel Destekçi amblemi, çerçevesi ve unvanı (yalnızca bu paketle açılır, satılmaz).
- Değer: reklam izlemeyi kapatır; ücretsiz oyuncuyla aynı Jeton kazancı, sadece zahmetsiz + rozet. (Jeton enflasyonu yaratmaz.)

**Ücretsiz Jeton kaynakları** (`FREE_TOKENS`, sunucuda işlenir, hepsi idempotent)

| Kaynak | Miktar | Sınır |
|---|---|---|
| Günlük giriş | 3,3,3,3,3,3,15 (7 günlük döngü) | günde 1; kaçırılan gün cezalandırılmaz |
| 8 dk veya uzun maç | +2 | günde en fazla 3 maç (6 Jeton) |
| Yeni seviye (2..16) | +5 | tek seferlik (75) |
| Yeni lig (Çavuş..Mareşal) | +25 | tek seferlik (200) |
| İlk zafer | +50 | tek seferlik |
| Hesap bağlama (Google/Apple) | +10 | tek seferlik; üretimde KAPALI (Revizyon 17) |
| Jeton reklamı | +3 | günde 5 (15), gönüllü |
| XP x2 reklamı | maçın XP'si x2 | günde 3, maç başına bir kez, gönüllü |

Aktif oyuncu için tipik gelir ≈ 10 Jeton/gün (ayda bir NADİR + bir yaygın). Tek seferlik toplam 425 Jeton. Eski hesaplara GERİYE DÖNÜK hediye verilmez.

**Ertelenenler (şimdi YOK):** "Kozmetik dene" ödüllü reklamı (günde 2), Sezon Kartı ("Komutan Kartı", ~$4.99 / 30 gün). Lansman verisi gelince eklenir.

**Elle test listesi**
- [ ] Mağaza > JETON: günlük ödül kartı (Gün n/7) üstte; TOPLA +3 Jeton verir, ikinci kez "zaten topladın". 7. gün +15. Ana menüde mağaza düğmesinde "🎁 GÜNLÜK ÖDÜL" görünür, toplanınca kalkar.
- [ ] 5 paket kartı tam sayıyla (1.050, 13.500; "1.1K" gibi yuvarlama YOK); ilk alımdan sonra "+%16 daha fazla" ... "+%49 daha fazla".
- [ ] Destekçi Paketi $2.99: satın alınca reklam kartı kaybolur, kart "AKTİF", amblem/çerçeve/unvan sekmelerinde Destekçi ürünleri SAHİPSİN olur.
- [ ] Reklam İzle: +3 Jeton, günde 5. Altıncıda "limit". İstemci miktarı değiştiremez (sunucu sabit 3).
- [ ] Maç bitince (>= 1 dk): "REKLAM İZLE: XP x2 (+N)" düğmesi; izlenince XP satırı iki katına çıkar ve düğme kaybolur; günde 3. Destekçide düğme yok, "(Destekçi x2)" yazar.
- [ ] 8 dk üstü maçta "+2 Jeton (maç)"; ilk zafer / yeni seviye / yeni lig için "🎁 ... +N" satırı görünür, aynı hediye ikinci kez gelmez.
- [ ] Bitiş ekranı iki düğme yan yana, ranked dahil 640x360'da panel ekrana sığar.

Testler: `t15` (sunucu: IAP merdiveni ve oranlar, günlük giriş döngüsü, Jeton/XP reklamı sınırları, maç Jetonu, kilometre taşları, Destekçi, eski hesap göçü), `t16` (istemci: jeton sekmesi, günlük ödül, reklam servisi, menü rozeti, bitiş ekranı), `t3` (IAP + reklam sunucu doğrulaması, yeni ID'ler), `t13` (katalog).


## Revizyon 8 — Elenme akışı ve moda göre maç süresi

**Süreler (sunucu, `GAME_RULES.modes`)**

| Mod | Maç sınırı | Ani Ölüm başlangıcı |
|---|---|---|
| Normal | 15 dk | 10. dakika |
| Ranked | 22 dk | 15. dakika |

Ani Ölüm çarpanları (asker x2, altın x1,5) iki modda aynı. Süre bitince en çok karolu kazanır. Jeton ile bomba Ranked'de de açık (değişmedi).

**Elenince**
- 1,5 sn sonra "ELENDİN" paneli: **İZLE / YENİDEN OYNA / ÇIK**. Maç bu arada bittiyse (tüm insanlar elendi) panel hiç görünmez, bitiş ekranı gelir.
- İZLE: üstte "👁 İZLİYORSUN" çubuğu (YENİDEN OYNA, ÇIK). Alt eylem şeridi, bomba ve bina düğmeleri gizlenir; harita canlı izlenir.
- YENİDEN OYNA: odadan temiz çıkar, AYNI modda yeni lobiye girer (sahne değişmez). ÇIK: ana menü.
- Elenmiş oyuncunun ayrılması CEZASIZ: Ranked'de normal sıralama LP'si işlenir, XP / Jeton ödülü yine verilir.
- Süre XP'si ve "8 dk maç Jetonu" şartı oyuncunun HAYATTA KALDIĞI süreye göre hesaplanır; izleyerek XP kasılamaz. Ödül en fazla bir kez verilir (çıkışta ya da maç sonunda).

**Elle test listesi**
- [ ] Normal maçta 10:00'da "ANİ ÖLÜM" bandı çıkar, 15:00'de maç süre dolumuyla biter. Ranked'de 15:00 / 22:00.
- [ ] Elenince toast "Elendiniz!", ~1,5 sn sonra panel. İZLE sonrası harita akmaya devam eder, dock yok.
- [ ] İZLE'den YENİDEN OYNA: lobi ekranı gelir, mod (normal/ranked) korunur. Ranked'de sıralama sonucu ve LP hesapta görünür.
- [ ] Elenip ÇIK: menüde XP / Jeton güncellenir (>= 1 dk oynandıysa).
- [ ] Başka biri elenince panel çıkmaz.
- [ ] 640x360'ta panel ve "İZLİYORSUN" çubuğu ekrana sığar, düğmeler çakışmaz.

Testler: `t17` (sunucu: mod süreleri, 10. dk Ani Ölüm, elenme zamanı, elenip çıkana ödül, çifte ödül yok), `t18` (istemci: panel durumları, dock gizleme, yeniden katılım, geciken panel), `t12` (15 dk normal mod bitişi).

## Revizyon 9 — Cila turu (sıralama, son dakika, kamera, izleme, ses)

**Yeni**
- **Canlı sıralama:** sağ üstte (otomatik saldırı çipinin altı) ilk 5 komutan, renk şeridi + harita yüzdesi. İlk 5'in dışındaysan son satırda sen görünürsün (amber). Üstte kalan maç süresi (⏱ m:ss); mod süresine göre (normal 15 dk, Ranked 22 dk).
- **Son 60 saniye:** süre kutusu kırmızıya döner, üstte "SON 42 SANİYE • ÖNDE: …" bandı çıkar; son 10 saniyede yanıp söner. 60. saniyede siren, son 10 saniyede her saniye tık, son 3 saniyede çift alarm (ve hafif titreşim).
- **Elenme anı:** kamera yumuşakça seni eleyen oyuncunun toprağına kayar (eleyen yoksa lidere), ~1,5 sn sonra İZLE / YENİDEN OYNA / ÇIK paneli gelir. Sen elenince "yenilgi" motifi çalar, başkası elenince eski kısa uyarı sesi.
- **İzleme:** "İZLİYORSUN" çubuğu artık altta ortada; TAKİP düğmesi kamerayı en çok karolu oyuncuya bağlar (lider değişince ya da ~8 karo kayınca yeniden hedefler). Haritaya elle dokunursan takip kapanır, düğmeyle yeniden açılır.
- Ani Ölüm bandı doğru değeri gösterir: asker x2, altın x1,5.

**Elle test listesi**
- [ ] Sıralama kutusu maç boyunca akıcı güncellenir; kendi satırın amber; isimler uzunsa "…" ile kısalır.
- [ ] 640x360'ta kutu, otomatik saldırı çipi ve toast'lar üst üste binmez.
- [ ] Süre 1:00'a inince banner + siren; 0:10'dan sonra kırmızı yanıp sönme; süre dolunca bitiş ekranı gelir.
- [ ] Elenince kamera eleyene kayar, panel sonra gelir; İZLE'de kamera lideri izler, parmakla kaydırınca takip kapanır.
- [ ] Ses: elenince minör motif, son dakikada siren, son 10 sn tıklar. Titreşim: 60. sn ve son 3 sn.

Testler: `t19` (sıralama verisi, kalan süre ve saat olayları, HUD kutusu + banner, kamera kayması, takip, izleme çubuğu, ses), `t18`, `t14` (sahne/HUD temeli).

## Revizyon 10 — Tam kod denetimi (hata taraması)

**Yöntem:** tüm `js/` ve `server/` dosyalarında eslint (tanımsız değişken, kullanılmayan, çift anahtar, erişilemeyen kod ...), import/export doğrulaması, `node --check`, sunucu işleyicilerine bozuk paket yağdırma, savaş motoruna rastgele geçerli/geçersiz eylem yağdırma (3 tohum x 9000 tick, bina/karo/asker/altın tutarlılık kontrolleriyle).

**Bulunan ve düzeltilen hatalar**
1. **Sunucu çökmesi (ciddi):** `lobby:join` yüküne `null` gönderen herhangi bir istemci sunucu işlemini düşürebiliyordu. Artık yük doğrulanıyor ve TÜM socket işleyicileri `try/catch` ile korunuyor (bozuk paket yalnızca o bağlantıyı etkiler).
2. **Hesap üretme seli:** bağlantı başına en fazla 3 yeni hesap (`rate_limited`).
3. **İZLE modu körlüğü:** toprağı kalmayan (elenmiş) oyuncu yalnızca 2 sn'de bir gelen uzak harita güncellemesini alıyor, savaş/bomba olaylarını ve krater bilgisini hiç almıyordu. Artık izleyici tüm haritayı anında görür; özel ittifak olayları hâlâ gitmez.
4. **Kaçırılan elenme olayı:** bağlantı kopukken elendiysen ve geri döndüysen İZLE paneli hiç çıkmıyordu. Artık yeniden bağlanma anlık görüntüsünden / istatistik paketinden algılanır.
5. **Lobide takılma:** "Bu hesap zaten bir maçta" gibi kodsuz lobi hataları bekleme ekranında bırakıyordu; artık menüye dönülür.
6. Ani Ölüm bandı metni (altın x1,5), config yorumları.

**Temiz çıkanlar:** savaş motoru fuzz (0 hata, 0 tutarlılık ihlali), import/export, sözdizimi, olay dinleyici temizliği, Ranked LP / ödül çifte işleme yok.

**Bilinen riskler (canlıya çıkmadan kapatılacak, backend sağlamlaştırma turu)**
- Reklam ödülü (Jeton / XP x2) istemci beyanına dayanıyor: günlük sınırla sınırlı ama sunucu tarafı reklam doğrulaması (SSV) yok.
- Satın alma makbuzu doğrulaması yok (üretimde test satın alması her zaman kapalı; Revizyon 40: `ALLOW_TEST_PURCHASES` üretimde yok sayılır). İşlem kimliği listesi son 50 ile sınırlı.
- Hesaplar tek JSON dosyasında; her değişiklikte tüm dosya yazılır. Çok oyuncuda gerçek veritabanı gerekir. Hesap/IP başına hız sınırı yok (sadece bağlantı başına).
- Günlük sıfırlama UTC'ye göre (Türkiye'de 03:00).
- `t3` testinde ~%10 oranında rastgele harita yüzünden "5x5 silo yeri bulunamadı" / hedef karo hatası çıkabilir; oyun hatası değil, testin rastgele harita bağımlılığı (tekrar çalıştırın).

Testler: `t20` (izleyici ilgi alanı + olay filtresi), `t21` (yedek elenme algılama, lobi hatası), `t17`, `t18`, `t19`.

## Revizyon 11 — Satır satır okuma denetimi (tüm mantık ve arayüz dosyaları)

**Yöntem:** `js/` ve `server/` altındaki tüm dosyalar baştan sona okundu (sunucu, ekonomi, savaş, asker, yapay zekâ, istemci dünyası, sahneler, HUD, mağaza, efektler, kozmetik çizimleri, ses, yardımcılar). Ardından tüm testler, eslint (0 hata), `node --check`, fuzz ve bozuk-paket testi yeniden çalıştırıldı.

**Bulunan ve düzeltilen**
1. **Dünya kamerasına sızan düğme süsleri (gerçek görsel hata):** oyun içi ses paneli (VolumePanel) düğmelerinin cam süsü grafikleri HUD kamerasından değil dünya kamerasından da çiziliyordu. `button()` artık `register` seçeneği alıyor, panel bunu kullanıyor.
2. **Eski oyuncu verisi (takılma riski):** bitiş ekranından doğrudan `joinLobby()` çağrılınca, sunucu lobiyi reddederse eski `you` / `youOwner` değerleri kalıp istemciyi yanlış duruma sokabiliyordu. `joinLobby` başında sıfırlanıyor.
3. **Ani Ölüm uyarısı:** metin sabit "altın x2" yazıyordu; artık `GAME_RULES.suddenDeath` değerlerinden (asker x2, altın x1,5) üretiliyor.
4. Küçük metin/yorum düzeltmeleri: mağaza "ürün hesabınızda yok" / "zaten sahipsiniz" mesajları, menüdeki giriş bonusu etiketi `STORE_CONFIG.authBonusTokens`'tan, `todayKey` UTC yorumu, Troops başlık yorumu, yetim belge yorumu.

**Okunup temiz çıkanlar:** Combat, Map, Troops, AI, config, cosmetics (201 ürün, 10 set, doğrulama 0 sorun), flags (222 kayıt, tekrar yok), server, database, economy, eventFilter, interest, Network, IAP, Auth, main, GameScene, HUD, StoreScene, MenuScene, Transitions, Ads, Widgets, Haptics, TestUI, MapStyle, AudioManager, Effects, CosmeticArt, Theme, Neon.

**Hâlâ doğrulanamayanlar (bu ortamda ağ ve cihaz yok):** gerçek Phaser çizimi ve kamera katmanları, gerçek cihaz davranışı (dokunma, titreşim, ses), gerçek ağ gecikmesi, `vite build`. Bunlar ilk Codespaces / cihaz testinde elle bakılmalı. Eslint'te 11 uyarı kaldı (kullanılmayan içe aktarmalar), hata yok.


## Revizyon 12 — Saldırı yüzdesi kuralı (boş toprak ≠ rakip)

**Yeni kural**
- **Boş toprağa genişleme** (çift dokunuş veya GENİŞLE düğmesi): alttaki yüzde düğmelerinden (10/25/35/50/75) hangisi seçiliyse o kadar asker gider. Otomatik genişleme de aynı yüzdeyle sürer.
- **Rakip veya kabileye saldırı** (çift dokunuş, SALDIR düğmesi, otomatik saldırı): yüzde yok, eldeki TÜM asker gider (%100). Seçili yüzde düğmesi bunu değiştirmez. Deniz çıkarması da aynı kuralı izler (boş kıyı = seçili yüzde, rakip kıyısı = tüm asker).
- Otomatik modda "%35 asker toplanıyor" bekleme eşiği ve yazısı tamamen kaldırıldı. Asker, bir saldırı için gereken en düşük sayının (100) altındaysa mod sessizce bekler, yazı çıkmaz.
- Sunucu artık `percent: 100` değerini de kabul eder (başka değerler hâlâ geçersiz). Kural istemcide zorlanır; sunucu yalnızca geçerli değerleri sınar.

**Elle test listesi**
- [ ] %10 seçiliyken boş toprağa çift dokun: genişleme %10 asker ile başlar, çipte/bildirimde "(%10)" yazar. %75'e geçip yeniden dene: daha çok asker gider.
- [ ] %10 seçiliyken rakibe çift dokun: yine TÜM asker gider (asker sayısı sıfıra yakın düşer), kartta düğme "SALDIR (TÜM ASKER)" yazar, "GÜÇ" göstergesi tüm askerle hesaplanır.
- [ ] Kabileye saldırı da tüm askerle gider.
- [ ] Otomatik modda "Asker toplanıyor ... %35" yazısı hiç çıkmaz.
- [ ] Tüm asker gönderince evin savunmasız kalması beklenen davranıştır: asker yeniden üretilir (üretim hızı değişmedi). Çok savunmasız hissettiriyorsa söyle, "son %X asker evde kalsın" gibi bir koruma ekleyebiliriz.

Testler: `t4` (HUD gösterge, otomatik mod, yüzde kuralı), `t6` (%100 tüm asker), `t11`, `t23` (yüzde doğrulaması), fuzz (100 dahil).

## Revizyon 13 — Dokunuş doğrudan eylem (karo seçme yok)

**Yeni**
- **Boş toprağa dokun:** karo seçilmez, kart açılmaz. Doğrudan GENİŞLE: alttaki yüzde düğmesindeki asker gider.
- **Kabileye dokun:** karo seçilmez, doğrudan SALDIR: tüm asker gider.
- **Rakip oyuncuya dokun:** doğrudan SALDIR (tüm asker). Rakip kartı (isim, rütbe, asker, İTTİFAK TEKLİF ET) da açılır; saldırıdan bağımsız, ittifak kurabilmek için.
- **Aynı yere ikinci dokunuş (çift dokunuş):** o hedefe OTOMATİK mod (boş toprak = otomatik genişleme, rakip/kabile = otomatik saldırı).
- **Kendi toprağına dokun:** hâlâ seçilir (İNŞA MENÜSÜ kartı). Karo seçmenin kalan tek anlamı bu.
- Harabeye dokunmak uyarı verir, hiçbir şey göndermez. Su / boşluğa dokunmak seçimi kapatır.
- Hızlı arka arkaya dokunuşta sunucunun bekleme süresi reddi artık sessiz (uyarı yazısı çıkmaz).

**Elle test listesi**
- [ ] Boş toprağa tek dokunuş: harita çizimi değişir, kart/seçim çerçevesi YOK, asker %seçili kadar gider.
- [ ] Rakibe tek dokunuş: tüm asker gider, rakip kartı açılır, kartta İTTİFAK TEKLİF ET çalışır.
- [ ] Kabileye tek dokunuş: kart yok, tüm asker gider.
- [ ] Aynı yere hızlı iki dokunuş: sağ üstte OTO çipi çıkar.
- [ ] Kendi toprağına dokunuş: İNŞA kartı açılır (sürükle-bırak inşa değişmedi).
- [ ] Sınırın olmadığı uzak bir karoya dokunmak: "sınırınız yok" uyarısı, eylem yok.

Testler: `t4` (dokunuş akışı, kabile, rakip kartı, otomatik mod).

## Revizyon 14 — İNŞA menüsü kalktı: bina kartları altta açıkta

**Yeni**
- **İNŞA düğmesi ve menüsü yok.** Alt şeridin üst satırında 6 bina kartı (Savunma Karakolu, Fabrika, Şehir, SAM, Liman, Füze Silosu) hep görünür: ikon, ad, güncel fiyat, boyut (2x2 / 3x3 / 5x5).
- **İnşa:** karta bas, parmağı / imleci haritaya sürükle, kendi toprağında bırak. Geçersiz yerde banner nedenini yazar, şerit üzerinde bırakırsan iptal. Altın yetmiyorsa kart soluk, fiyat kırmızı.
- **BOMBA AT** altta sağda kalıcı düğme (bekleme süresi / havadaki füze göstergesi aynen). Dokununca bomba türü + Altın / Jeton seçimi paneli açılır, sonra haritada hedef seçilir.
- **Alt şerit düzeni:** üst satır bina kartları; alt satır GERİ ÇEK (sol), yüzde düğmeleri (orta), BOMBA AT (sağ). Şerit yüksekliği 124 px (eskiden 70), harita alanı biraz daraldı.
- Kendi toprağına dokunmak artık hiçbir şey yapmaz (eskiden İNŞA kartı açardı).
- Rakip kartının eylem düğmeleri kartın yanına alındı (alt şeride taşmasın diye).

**Elle test listesi**
- [ ] Maça girince 6 kart alt şeritte görünür; elenince (izleme) şerit gizlenir.
- [ ] 640x360 ve geniş ekranda kartlar taşmaz, adlar sığar, düğmeler üst üste binmez.
- [ ] Kartı sürükleyip kendi toprağında bırakınca bina kurulur; fiyat bir sonraki kopya için yükselir.
- [ ] Bomba paneli açıkken alt şeritteki kartlara yanlışlıkla dokunulmuyor mu? (panel şeridin üstünde bitmeli)
- [ ] Alt şerit yüksekliği haritayı fazla kapatıyor mu? Kapatıyorsa söyle, kartları küçültürüz veya yüzde satırıyla birleştiririz.

Testler: `t4` (kart şeridi, yerleşim 3 boyutta, sürükle-bırak, fiyat merdiveni), `t18` (elenince şerit gizli).

## Revizyon 15 — Askeri Taktik Görsel Devrimi

**Yeni**
- **Emoji yok.** Oyun arayüzünde (menü, HUD, kartlar, harita plakaları, mağaza, bitiş ekranı) emoji kalmadı. Yeni `js/ui/Icons.js`: tek renkli, keskin hatlı vektör ikonlar (Graphics ile çizilir, tek renge boyanır). Bina ikonları: Şehir, Fabrika, Füze Silosu, SAM, Liman, Savunma Karakolu. Ayrıca asker, jeton, altın, lig ve rütbe (Er, Onbaşı ...) ikonları.
- **Tipografi.** Rajdhani (Google Fonts). Sadece başlıklar Bold; istatistik ve fiyatlar normal / SemiBold. Boyutlar telefonda okunsun diye ~%16 büyütüldü. Yazı tipi yüklenmeden oyun başlamaz (açılışta font beklenir).
- **Harita.** Su / ova / yayla renkleri birbirinden net ayrıldı (canlı ama mat). Orman, çöl ve dağ için hafif desenli dokular eklendi (yalnız görsel; arazi mantığı değişmedi). Oyuncu toprak renkleri daha doygun ve parlak.
- **Logo.** Düz "VANTAGE" yazısı kalktı; yerine vektör logo (kalkan + dünya haritası + iç içe V) ana menüde. Açılış (boot) ekranında da SVG olarak görünür.
- **Bomba ikonları.** Napalm (kırmızı), Kimyasal (yeşil), Nükleer (sarı), Hidrojen (mor): her satırda renkli şerit + ikon + ad + fiyat. Bomba paneli 640x360'ta alt şeridin üstünde bitecek şekilde sıkıştırıldı.
- **Yerleşim.** Üst çubuk 54, alt şerit 128, seçili kart paneli 140 px; lider tablosu / sıralama satırları büyütülen yazıya göre ayarlandı.

**Elle test listesi**
- [ ] Hiçbir yerde emoji / kare kutu (eksik glif) görünmüyor mu? (menü, kartlar, mağaza, maç sonu, harita plakaları)
- [ ] İnternet VARKEN yazı tipi Rajdhani mi? (Google Fonts yüklenmezse varsayılan sans-serif'e düşer; çalışır ama farklı görünür.)
- [ ] Açılışta SVG logolu ekran görünüp oyun hazır olunca kayboluyor mu? Hep ekranda kalırsa söyle.
- [ ] Ana menüde logo net mi, taşıyor / bulanık mı?
- [ ] Harita: su, ova, yayla ayırt ediliyor mu? Orman / çöl / dağ dokuları göze batmadan görünüyor mu? Yakınlaşınca desen kaybolmasın.
- [ ] Oyuncu toprağı rakip ve nötr topraktan net ayrılıyor mu?
- [ ] Bomba paneli: 4 satır, doğru renk (kırmızı, yeşil, sarı, mor), ikon + altın / jeton fiyatı okunuyor mu?
- [ ] 640x360 telefon yatay ve geniş ekranda: üst çubuk, alt şerit kartları, lider tablosu, sıralama kutusu, seçim paneli üst üste binmiyor mu? (Yazılar büyüdü, en riskli yerler burası.)
- [ ] Mağaza sayfaları (Kozmetik / Jeton / Gold): fiyatlar, bakiye, jeton ikonu taşmadan görünüyor mu?

**Bilinen sınırlar (dürüst liste)**
- Ülke bayrakları (197 adet) hâlâ emoji bayrak glifi; bayrak ikonları vektöre çevrilmedi. Neon.js `flagGlyph` şimdilik ISO kodu döndürüyor. Kozmetik amblem / set katalogundaki ~60+ emoji de bilerek bırakıldı (2. tur önerisi).
- Gerçek ekran çıktısı sahte Phaser ile doğrulanamaz: ikon / logo çizimi ve biyom haritası ayrı bir Chromium emülatörüyle görsel olarak kontrol edildi, ama oyunun kendi sahnesi gerçek cihazda ilk kez sen test edeceksin.
- Google Fonts'a bağımlı. Android'de çevrimdışı çalışması için Rajdhani dosyalarını pakete gömmek gerekir (Capacitor aşamasında yapılacak).
- `index.html` başlık / meta etiketinde marka adı "VANTAGE" metni olarak durur; menüde yalnız logo ve "W O R L D  P v P" yazısı var.

Testler: `t24` (ikon seti eksiksiz mi, bomba renk tonları, NaN yok, emoji yasağı, font ve ağırlık kuralları, biyom varlığı ve belirliliği, su / ova / yayla ayrımı, oyuncu renk doygunluğu); `t4`, `t5`, `t9`, `t19` yeni yerleşime göre güncellendi.

## Revizyon 16 — Premium Mağaza Vitrini

**Yeni**
- **VİTRİN sekmesi (mağazanın ilk sayfası).** Mağazaya girince önce burası açılır: **GÜNÜN TEKLİFİ** büyük kart + öne çıkan Jeton paketleri + "Tüm Jeton paketleri" bağlantısı. Sekme sayısı 6 -> 7.
- **Günün Teklifi (%50).** Her gün bir bayrak / çerçeve / amblem yarı fiyatına. Kartta: parlayan "GÜNÜN TEKLİFİ" rozeti, ürün resmi (çerçeve canlı animasyonlu), üstü çizili eski fiyat, yeni fiyat, "-%50" damgası ve "Teklif bitiyor: 12 saat 30 dk" geri sayımı. Ürün kendi sekmesinde de "-%50" etiketi ve indirimli fiyatla görünür. **Fiyatı sunucu uygular** (istemci fiyatı belirleyemez); aynı ürün ertesi gün tam fiyattır. Seçim gün anahtarından (UTC) türetilir: herkese aynı teklif, dünkü ürün tekrar gelmez, kazanılarak açılan / lig kilitli / ücretsiz ürünler teklife girmez. Yeni dosya: `js/data/deals.js`.
- **Önizleme.** Sahip olmadığın bir **bayrağa** (ülke / tarihi / efsanevi) veya **isim çerçevesine** dokununca mini harita sahnesi açılır: senin toprağın, isim plakan, asker sayısı ve birlikler. Bayrakta "Bu bayrak senin bölgende böyle görünecek"; çerçevede kendi isminin (profil adın) çerçeve içinde canlı animasyonla görünüşü. Satın al / kuşan / çıkar düğmeleri önizlemenin içindedir. Sahip olduğun ürüne dokununca eskisi gibi doğrudan kuşanır / çıkarır.
- **Rozetler.** Jeton paketlerinde **EN POPÜLER** (700 Jeton paketi) ve **EN AVANTAJLI** (en yüksek bonus oranlı paket): alevli, nabız gibi atan, üstünden parlama bandı geçen animasyonlu şerit. Kısıtlı ürünlerde **LİMİTLİ** etiketi.
- **Satın alma şöleni.** Başarılı satın almada: ekranda konfeti patlaması + iki köşeden konfeti topu, yeni "çınlama" sesi (`purchase`), ürün parlayan bir rozet olarak **ilgili sekmeye uçar** ve sekme kısa süre yeşil yanar. Jeton paketinde Jeton bakiyeye uçar. Reklam / günlük ödülde küçük parıltı + eski jeton sesi.
- **Jetonun Yetmiyor.** Bakiye yetmezse kırmızı "Jetonun Yetmiyor" penceresi: eksik miktar, **önerilen en küçük paket** ve **JETON AL** (Jeton sekmesine götürür, önerilen paket yeşil çerçeve + "ÖNERİLEN" ile vurgulanır). Reklam hakkın varsa pencerede ayrıca "REKLAM İZLE" düğmesi çıkar. Çerçeve / bayrak önizlemesinde uyarı ve "JETON AL" düğmesi aynı yerde.
- **Sabit "REKLAM İZLE" düğmesi.** Her sekmede sağ altta, altın renkli ve nabız gibi parlayan: "REKLAM İZLE / +3 JETON KAZAN • 0/5". Limit dolunca "LİMİT DOLDU", Destekçi Paketi varsa "DESTEKÇİ AKTİF" (dokununca nedenini söyler). İçeriğin altında düğme için boşluk bırakıldı; toast mesajları düğmenin üstünde çıkar. Jeton sekmesindeki eski "Reklam İzle" kartı kaldırıldı (aynı iş tekrar etmesin).

**Değişen dosyalar:** `StoreScene.js` (tam yeniden yazım), `IAP.js` (paket rozeti + `suggestPackage`), `Ads.js` (`storeButtonState`), `Neon.js` (`drawBadge`, `Burst`), `AudioManager.js` (`purchase` sesi), `cosmetics.js` (`isLimitedItem`), `config.js` (`IAP.popularId`), `server/database.js` (teklif fiyatı + `paid`), yeni `data/deals.js`.

**Elle test listesi**
- [ ] Mağazaya girince VİTRİN açılıyor mu? Günün Teklifi kartı taşmadan görünüyor mu (640x360 dahil)? Geri sayım dakikada bir azalıyor mu?
- [ ] Teklifteki ürüne dokun: önizleme / onay indirimli fiyatı gösteriyor mu? Satın alınca bakiyeden **indirimli** tutar düşüyor mu?
- [ ] Bir bayrağa dokun: sahne açılıyor mu, bayrak plakanın üstünde mi? Çerçevede kendi adın animasyonlu çerçevenin içinde mi?
- [ ] Jeton sekmesi: EN POPÜLER / EN AVANTAJLI rozetleri alev alev, okunaklı ve kartlara binmeden duruyor mu?
- [ ] LİMİTLİ etiketi: Amblem sekmesinde ligle açılan ürünlerde (ör. Gazi Madalyası) görünüyor mu? Bayrak / ürün resmini fazla kapatıyor mu?
- [ ] Satın al: konfeti, çınlama sesi, ürünün sekmeye uçuşu. Ses çok yüksek / tiz mi? Konfeti kasıyor mu (düşük telefonda)?
- [ ] Bakiye yetmezken bir ürüne dokun: "Jetonun Yetmiyor" -> JETON AL -> önerilen paket vurgulu mu?
- [ ] Sağ alttaki REKLAM İZLE düğmesi her sekmede görünüyor, kaydırınca içerik altında kalan satırlara ulaşılabiliyor mu? Limit / Destekçi durumlarında yazısı doğru mu?
- [ ] Gün değişimi (UTC 00:00 = Türkiye 03:00, Belgrad 01:00): yeni teklif geliyor mu?

**Bilinen sınırlar (dürüst liste)**
- **Reklam ödülü +3 Jeton** (config `ADS.shopExitReward`), istediğin gibi +5 değil. Bu sayı Destekçi günlük ödülünü ve ekonomiyi de belirlediği için sessizce değiştirmedim; düğme yazısı bu sayıdan otomatik gelir, 5 yapmak tek satırdır (Destekçi günlük bonusu 15 -> 25 olur).
- **Günün Teklifi herkese aynıdır** ve UTC gece yarısı değişir (günlük ödül / reklam sayacıyla aynı sınır). Teklif ürününe zaten sahipsen kart "SAHİPSİN" yazar. Sunucu ile cihaz saati arasındaki fark gece yarısına yakın bir alışverişte kartta eski, sunucuda yeni fiyat görünmesine yol açabilir; ücreti her zaman sunucu belirler.
- **LİMİTLİ süre sınırı demek değildir**: gerçek bir "sezon / süreli" sistemimiz yok. Etiket yalnızca erişimi kısıtlı ürünlerde (Ranked lig kilidi, Ranked / Destekçi ile kazanılanlar; şu an 11 ürün) çıkar. Süreli ürün istiyorsak ayrı bir sezon sistemi gerekir.
- **"Envantere uçuş"**: ayrı bir envanter ekranı yok; ürün ilgili sekmeye (BAYRAK / KİMLİK / ... ) uçar.
- Önizleme **yalnızca bayrak ve isim çerçevesi** için; amblem ve diğer kozmetiklerde eski onay penceresi (indirimli fiyatla) var. Önizlemede plaka oyundakinin sadeleştirilmiş hâlidir (rütbe satırı yok); bayrak okunsun diye büyütülmüştür.
- Ses (çınlama) yalnızca yapısal olarak test edildi (katmanlar çalıyor, hız sınırı var); kulakla dinlenmedi. Konfeti performansı gerçek telefonda görülmedi (parçacık sayısı 420 ile sınırlı).
- Rozet ve önizleme çizimi gerçek tarayıcıda (Chromium) görsel olarak kontrol edildi; ancak mağaza sahnesinin yerleşimi ve animasyon akışı gerçek Phaser'da ilk kez sende görülecek.
- Ülke bayrakları ve amblemler hâlâ emoji (önceki turdan kalan sınır).

Testler: `t25` (günün teklifi seçimi / fiyat / geri sayım, LİMİTLİ kuralı, paket rozetleri ve öneri, reklam düğmesi durumları, rozet ve konfeti çizimi, ses, vitrin / önizleme / yetersiz Jeton / şölen / sabit düğme akışları, 4 ekran boyutu), `t26` (sunucu teklif fiyatı: bayrak / çerçeve / amblem, ertesi gün tam fiyat, yetersiz Jeton). `t9`, `t16` yeni sekme sayısı ve sabit reklam düğmesine göre; `t3`, `t10`, `t13` teklif gününe bağlı flaky olmasın diye fiyatı `effectivePrice` ile hesaplayacak şekilde güncellendi.

## Revizyon 17 — Saldırı %75, otomatik mod yok, ada çıkarması düzeltmesi, Türkiye saati

**Ne değişti**
- **Saldırı ve çıkarma evdeki askerin %75'ini gönderir** (rakip, kabile ve deniz çıkarması). Kalan %25 evde savunur ve üretir. Peş peşe dokunuşlar bağımsızdır: %75, sonra kalanın %75'i; toplam üst sınır yok. Boş toprağa genişleme yine seçili yüzde düğmesini (10/25/35/50/75) kullanır. Sunucu artık %100'ü geçersiz sayar (`fullAttackPercent: 75`).
- **Otomatik mod tamamen kaldırıldı.** Çift dokunuşun özel bir işlevi yok; aynı noktaya 340 ms içinde gelen ikinci dokunuş yok sayılır (çift fırlatmayı önler). HUD'daki otomatik çipi kalktı.
- **Dokunuş geri bildirimi:** boş toprakta karoda "GENİŞLE %x • asker", rakip/kabilede "SALDIR %x • asker", ada hedefinde "ÇIKARMA %x • asker" yüzer yazısı çıkar. Seçim ipucu: "DOKUN: GENİŞLE / SALDIR (%75) / DENİZ ÇIKARMASI".
- **Ada hatası düzeldi:** karayla bağlantısı olmayan bir adaya dokununca eskiden kendi sınırında genişleme başlıyordu. Artık hedef başka bir kara kütlesindeyse deniz çıkarması gider: hedef kıyıysa orası, iç kısımsa en yakın kıyı karosu iniş noktası olur; aynı denizi paylaşan en yakın liman kullanılır. Limanın yoksa "Ada için önce kıyıya bir Liman inşa edin." uyarısı çıkar ve hiçbir şey gönderilmez. Yeni harita verisi: `landMass` etiketi.
- **Hesap bağlama ödülü +100 → +10 Jeton.** Kimlik sunucuda doğrulanmadığı için üretimde (`NODE_ENV=production`) KAPALI; menüdeki "+10 JETON" vaadi de gizlenir. Geçici açmak için `ALLOW_UNVERIFIED_AUTH_BONUS=1` (yalnızca test). Kapalıyken hesap "alındı" sayılmaz; gerçek doğrulama gelince alınabilir.
- **Şehir** açıklaması düzeltildi: yalnızca +25K asker kapasitesi verir, gelir yok.
- **Günlük sıfırlama Türkiye saatine (UTC+3, gece 00:00) alındı:** günlük giriş ödülü, reklam/XP sayaçları, maç başı ödül sayacı, Günün Teklifi. İstemci ve sunucu aynı `dayKey` fonksiyonunu kullanır (`js/config.js`). Eski revizyonlardaki "UTC 00:00 = Türkiye 03:00" notları artık geçersizdir.
- Maç sonu kuralı değişmedi (süre bitişi kabul; Ani Ölüm oyunu hızlandırıyor; %80 yedek kural duruyor).

**Elle test listesi**
- [ ] Rakibe tek dokunuş: "SALDIR %75 • asker" yazısı, evdeki asker yaklaşık %25'e düşer, üretim sürer.
- [ ] Aynı rakibe hemen (340 ms içinde) ikinci dokunuş: ikinci saldırı başlamaz. Biraz bekleyip tekrar dokun: kalanın %75'i gider.
- [ ] Boş toprağa dokun: "GENİŞLE" yazısı, seçili yüzde kadar asker.
- [ ] Ada: limansızken adaya dokun → uyarı, asker gitmez. Liman kurunca dokun → "ÇIKARMA %75" ve gemi ada kıyısına gider.
- [ ] Ada iç kısmına dokun: en yakın kıyıya çıkarma.
- [ ] Aynı kara kütlesindeki boş toprak: çıkarma değil, normal genişleme.
- [ ] Yeni hesapla geliştirme sunucusunda Google/Apple bağla: +10 Jeton, bir kez. `NODE_ENV=production` ile: menüde "+10" vaadi yok.
- [ ] Gece 00:00 (Türkiye) geçince günlük ödül ve reklam sayaçları sıfırlanıyor, Günün Teklifi değişiyor.
- [ ] Şehir kartı: "Asker kapasitesini +25K artırır."

**Bilinen sınırlar (dürüst liste)**
- Yüzer "GENİŞLE / SALDIR / ÇIKARMA" yazılarının yerleşimi ve okunurluğu gerçek Phaser'da ve telefonda görülmedi; sahte Phaser ile yalnızca çağrılar ve metinler test edildi.
- Ada kuralı harita geometrisine dayanır (kara kütlesi etiketi). Çok dar boğaz/kıyı şekillerinde iniş noktası beklenmedik bir kıyı olabilir; telefonda birkaç ada denenmeli.
- Hesap bağlamada kimlik hâlâ sunucuda doğrulanmıyor; üretimde ödülün kapalı olması geçici bir kilittir, gerçek çözüm değil.
- Cihaz saati Türkiye saatine göre değil UTC üzerinden hesaplanır (Türkiye'de yaz/kış saati yok, sabit UTC+3); yurt dışındaki oyuncular da Türkiye gece yarısında sıfırlanır.
- Maç süresi bitişiyle kapanan maçlar hâlâ olabilir; denge simülasyonu çalıştırılmadı.

Testler: `t4` (dokunuş akışı, 340 ms yok sayma, etiketler, %75, ada/deniz çıkarması bloğu), `t6` (%75 gönderilir, %25 evde, 100 geçersiz), `t11`, `t23` (geçerli yüzdeler 10/25/35/50/75), `t3` (+10 hesap bağlama), `t16`, `t25` (Türkiye saati anahtarları), `t27` (yeni: auth bonus açık/kapalı, Türkiye gece yarısı sınırı).

## Revizyon 18 — İlk maç rehberi (yalnızca hesabın ilk maçında)

**Ne var**
- Saydam bir **görev kutusu** (sol altta, alt şeridin hemen üstünde; haritaya dokunuşları engellemez) ve haritada **parlayan halka + zıplayan ok** çıkar. 3 görev, her biri gerçek oyun eylemiyle tamamlanır:
  1. **FABRİKA KUR:** FABRİKA kartında ok ve çerçeve, kartla haritadaki parlayan alan arasında akan noktalı yol. Fabrika gerçekten kurulunca biter. Altın yetmiyorsa kutu "Altının birikmesini bekle" der.
  2. **TOPRAĞINI GENİŞLET:** sınırındaki boş araziye yeşil halka. O araziye dokunup genişleme başlayınca biter.
  3. **RAKİBE SALDIR:** sınırın bir rakibe / kabileye değiyorsa kırmızı halka ("Evdeki askerinin %75'i saldırır"). Değmiyorsa kutu "Rakibe doğru genişlemeye devam et" der ve halka rakibe doğru bir boş araziyi gösterir. Saldırı başlayınca rehber biter.
- Hedef ekran dışındaysa kenarda hedefe bakan ok çıkar; **GÖSTER** düğmesi kamerayı hedefe kaydırır. **ATLA** rehberi hemen kapatır.
- Görev bitince kutu yeşile döner ("GÖREV TAMAM"), 1 sn sonra sıradakine geçer.

**KESİN KURAL: sadece ilk maç.** Rehber ancak şu üç koşulun hepsi doğruysa çıkar: mod Casual · sunucudaki profilde oynanmış maç sayısı 0 · bu cihazda daha önce hiç başlamamış. "Görüldü" bayrağı (`vantage.tutorial.v1`) rehber **başlarken** yazılır; maçı yarıda bırakmak, ATLA, elenmek ya da bağlantı kopması ikinci kez çıkmasına yol açmaz. Depolama yazılamasa bile aynı oturumda tekrar çıkmaz. Ranked'de hiç çıkmaz. Maç lobiden önce iptal olursa (oyun hiç başlamadıysa) bayrak yazılmaz.

**Elle test listesi**
- [ ] Yeni hesap / temiz veriyle ilk Casual maç: görev kutusu çıkıyor, ok FABRİKA kartını gösteriyor.
- [ ] Fabrikayı kart sürükleyerek kur: kutu "GÖREV TAMAM", sonra 2/3.
- [ ] Parlayan boş araziye dokun: genişleme başlıyor, 3/3'e geçiyor.
- [ ] Rakibe yakın değilken 3/3: "genişlemeye devam et"; sınır temas edince kırmızı halka ve "%75" metni.
- [ ] Rakibe dokun / SALDIR: "Rehber bitti", kutu kayboluyor.
- [ ] Maçtan çık, yeni maç aç: rehber KESİNLİKLE çıkmıyor. Uygulamayı kapatıp aç: yine çıkmıyor.
- [ ] İlk maçta ATLA: kutu kayboluyor, sonraki maçta çıkmıyor.
- [ ] Rehber açıkken haritaya kaydır / yakınlaştır: halka ve ok haritada doğru yerde kalıyor.
- [ ] 640x360 ve geniş telefon ekranı: kutu üst çubuğa ve alt şeride binmiyor, bina kartları kutunun altında kalmıyor.
- [ ] Sunucu hesabı olan ama bu cihazda ilk kez oynayan oyuncu (profilde maç sayısı > 0): rehber çıkmıyor.

**Bilinen sınırlar (dürüst liste)**
- Halka, ok, kesikli yol ve kutu yerleşimi yalnızca sahte Phaser'da test edildi (hedefin seçimi, adım geçişleri, bayrak kuralları, çizim çağrıları). Gerçek ekranda doğru yeri gösterdiği, kutunun okunurluğu ve parmakla kaydırırken akıcılığı ilk kez telefonda görülecek.
- "Bu hesabın ilk maçı" sunucunun maç sayısına ve cihaz bayrağına dayanır. Uygulamayı silip yeni (anonim) hesapla girersen rehber yeniden çıkar. Hesap sunucuda doğrulanmadığı için başka çözüm şimdilik yok.
- Maç sayısı maç bitince artar: ilk maçı yarıda bırakıp hesabı değiştirmeden yeniden girersen cihaz bayrağı devreye girer ve rehber yine çıkmaz.
- Rakip karayla ulaşılamayan bir adadaysa 3. görev atlanır, rehber 2. görevden sonra kapanır (deniz çıkarması anlatılmıyor).
- Rehber ödül vermez (ekonomi değişmedi). Eklenebilir, ama bu bir denge kararı.
- Maç sürerken botlar oynamaya devam eder; rehber maçı durdurmaz.

Testler: `t28` (yeni: uygunluk kuralları, bayrağın başlarken yazılması, adım geçişleri, hedef seçimi, yanlış oyuncunun olaylarının sayılmaması, ATLA, maç bitişi, bozuk depolama, 640x360 yerleşim). Diğer tüm istemci ve sunucu testleri değişmeden geçiyor.


## Revizyon 19 — Dokunuş modeli, SALDIR/ÇIKARMA, denge, Gündüz Okyanus haritası

**Ne değişti**
- **Dokunuş modeli:** tek dokunuş yalnızca seçer / önizler, **çift dokunuş** (aynı noktaya, en fazla 450 ms ve 34 px içinde) tek seferlik eylemi başlatır. Otomatik mod hiçbir yerde yok.
  - Boş arazi: "GENİŞLE %X • ~N karo" etiketi ve halka; çift dokun = genişle.
  - Rakip / kabile: bilgi kartı (asker sayısı) ve **SALDIR** düğmesi; düğmeye bas ya da çift dokun.
  - Adaya / kıyıya: **ÇIKARMA** (liman gerekir).
- **Etiketler:** rakip ve kabile için yalnızca "SALDIR", deniz için "ÇIKARMA". "%75" ve "TÜM ASKERLER" yazısı kalmadı; arka planda evdeki askerin %75'i gider, %25'i savunur.
- **Denge:** saldıran avantajlı (saldıran kayıp çarpanı 0,6), fethedilen karodan ganimet (%20), kabile fethi ucuz (karo maliyeti tavanı 30). Sayılar yalnızca yapay zekâ botlarıyla yapılan simülasyonla ayarlandı.
- **Hızlı boş arazi genişlemesi:** süre sabit (~4 sn), "~N karo" etiketiyle önceden görünür; %25 basınca yavaş yavaş sürünmez.
- **Gündüz Okyanus:** sığ su → derin su geçişi, kıyı şeridi, köpük; harita arka planı da temaya uyar. Diğer harita temaları (toplam **7**, 17 değil) kara / deniz kontrastına göre yeniden boyandı; kural `t29` ile test edilir.
- **Rehber metinleri** yeni saldırı akışına göre güncellendi (çift dokun, SALDIR düğmesi).
- Denetim: Türkçe büyük harf (`BOMBA` adları `tr-TR`), kullanılmayan içe aktarmalar, eski "otomatik" yorumları temizlendi.

**Elle test listesi**
- [ ] Önce eski sürümü ele: `bash setup.sh`, `npm run dev:all` yeniden başlat, tarayıcıda sert yenile (eski sürümde kategori menüsü, OTOMATİK çipi, "TÜM ASKERLER" görünür; yenisinde yok).
- [ ] Boş araziye tek dokun: etiket + halka çıkıyor, genişleme BAŞLAMIYOR.
- [ ] Aynı yere hızlı ikinci dokun: genişleme başlıyor, ~4 sn'de bitiyor.
- [ ] Rakibe tek dokun: kart + SALDIR, saldırı başlamıyor. SALDIR'a bas: başlıyor.
- [ ] Rakibe çift dokun: başlıyor. Farklı noktalara art arda dokun: çift sayılmıyor.
- [ ] Kabileye saldır: ucuz fethediliyor, askerler tükenmiyor.
- [ ] Saldırı sonrası evde yaklaşık %25 asker kalıyor.
- [ ] Haritada deniz / kara / kıyı net ayırt ediliyor; her harita temasını mağazadan dene.
- [ ] İlk maçta rehber metinleri doğru mu (3. adım: SALDIR).
- [ ] İnşaat kartları altta sabit, kategori menüsü yok.

**Bilinen sınırlar (dürüst liste)**
- Harita renkleri ve dokunuş hissi gerçek cihazda görülmedi; çift dokun süresi (450 ms) elle ayarlanabilir.
- Denge sayıları insan oyuncu değil botlarla ölçüldü; "kartopu" riski var (büyüyen daha da büyür).
- Kendi sınır rengi parlak karada yeterince görünmeyebilir, doğrulanmadı.
- Yazı tipi (Rajdhani) Google Fonts'tan gelir, ağ yoksa sistem yazı tipine düşer; çevrimdışı paketlenmedi. Bayrak / amblem emojileri cihaza göre farklı görünebilir.

Testler: `t4` (dokunuş akışı), `t6` (%75 gönderim, boş arazi bitişi), `t3`, `t28` (rehber), `t29` (yeni: harita tema kontrastı).

## Revizyon 20 — Ciddi Askeri Tema (War Room)

**Ne değişti**
- **Palet:** antrasit zemin (#141517), zeytin (#4b5320) ve kehribar (#c28b35) vurgu, kuru kan kırmızısı (#8b1a1a), solgun taktik mavi (#3b5c7a), kirli beyaz yazı (#d1d5db), mat gri (#6b7280). Kendi toprağın mat kamuflaj yeşili (`OWN_TERRITORY`, #4f6228).
- **Cam efekti yok:** tüm paneller opak, keskin köşeli metal plakalar (perçin + çizik). Düğmeler tuş takımı gibi kare; basınca 2 px içeri batar (~130 ms). Yazı parlaması ve gölgesi kaldırıldı.
- **Neon / parlama yalnızca mağazadaki prestij ürünlerinde** (Destansı, Efsanevi). Konfeti yok: satın almada amber mürekkepli **"TEDARİK ONAYLANDI"** damgası. Ekran sarsıntıları duruyor, fetih parlaması toz oldu.
- **Yazı tipleri:** gövde Rajdhani; başlıklar, büyük düğmeler ve "VANTAGE" için stencil (Black Ops One, ikinci seçenek Teko).
- **Harita:** tozlu, doygunluğu düşürülmüş renkler; bina simgeleri mat ve kare; oyuncu renkleri 60–170° yeşil aralığını kamuflaj için ayırıyor, doygunluk %80.
- **Mağaza bölümlemesi:**
  - Yaygın / Nadir: mat ve ucuz, 50–150 Jeton. Harita temaları hep ucuz ve sade.
  - Destansı / Efsanevi: prestij, 800–2500 Jeton; neon, plazma, canlı efektler yalnızca burada. Setler 4800 Jetona kadar.
  - "Konfeti" zafer efekti **"Zafer Fırtınası"** adıyla prestije taşındı.
  - Prestij kartlarında nabız atan neon çerçeve ve "PRESTİJ" alev rozeti; önizleme penceresinde neon çerçeve.
- **Kod yapısı:** yeni `js/ui/Plates.js` (plaka / tuş / çip + yeniden çizim senkronu), `js/ui/Stamp.js` (damga), `js/data/colorMath.js` (saf renk matematiği, sunucu ile paylaşılabilir). `Theme.js` anahtar adlarını korudu, değerleri değişti.

**Elle test listesi**
- [ ] `bash setup.sh`, `npm run dev:all` yeniden başlat, tarayıcıda sert yenile. Açılış ekranı antrasit, parlama yok.
- [ ] Başlık ve büyük düğmelerde stencil yazı tipi yükleniyor mu? **"ĞŞİıÖÇÜ" harflerini özellikle ara** (ör. "ÇIKARMA", "SALDIR", "ŞİFRE"): eksik harf varsa yazı tipi bu glifleri taşımıyor demektir, bana bildir.
- [ ] Her düğmeye bas: 2 px içeri batıyor, bırakınca dönüyor; kartlar kaydırılırken plaka süslemeleri (perçin) kayıyor, geride kalmıyor.
- [ ] Oyun içi HUD, bina kartları, ayarlar, rehber kutusu: köşeler keskin, cam / bulanıklık yok. (Rehber kutusu bilerek yarı saydam.)
- [ ] Harita: kara / deniz / kıyı net mi; kendi toprağın kamuflaj yeşili ile orman biyomunu ayırt ediliyor mu (bkz. sınırlar).
- [ ] Rakip renkleri yan yana ayırt ediliyor mu (3–4 rakipli maçta).
- [ ] Fetih: parlama yerine toz; ekran sarsıntısı çalışıyor.
- [ ] Mağaza: Yaygın / Nadir kartlar mat, Destansı / Efsanevi kartlar neon çerçeveli ve "PRESTİJ" rozetli. Fiyatlar 50–150 / 800–2500 aralığında.
- [ ] Bir sade ve bir prestij ürün satın al: sade = damga, prestij = damga + kıvılcım; konfeti çıkmamalı. Jeton yetmezse "JETONUN YETMİYOR".
- [ ] "Zafer Fırtınası" kozmetiğini zafer ekranında dene.
- [ ] 7 harita temasını mağazadan sırayla dene; hepsi sade görünmeli.

**Bilinen sınırlar (dürüst liste)**
- **Kamuflaj / orman:** kendi toprağın (#4f6228) orman biyomunun üstünde yaklaşık 13 ΔE ile ayrılıyor (ova ve çöl üstünde çok daha net). Tam mat kalırken bunu büyütmek mümkün değil; sınır çizgisi yardım ediyor ama yoğun ormanda zayıf kalabilir. Gerçek ekranda bakıp karar vereceğiz.
- **Oyuncu renk ayrımı düştü:** yeşiller kamuflaja ayrıldığı için ilk 8 oyuncuda ortalama en küçük renk farkı ~36'dan ~25'e indi. 60 oyunculu uç durumlarda bazı çiftler birbirine yakın.
- **Yazı tipi:** Black Ops One / Teko Google Fonts'tan gelir; ağ yoksa sistem yazı tipine düşer ve görünüm değişir. Çevrimdışı paketlenmedi. Türkçe harf kapsamı yalnızca kod tarafında kontrol edildi, ekranda doğrulanmadı.
- **Gerçek cihaz testi yok:** renkler, kontrast ve basma hissi Codespaces'te telefonda ilk kez görülecek. Kontrast oranları hesapla ölçüldü (panel yazısı ≥ 12:1, düğme etiketi ≥ 4,5:1), gözle değil.
- Dünya etiketlerindeki yazı dış çizgileri okunabilirlik için bilerek kaldı; prestij ürünler bilerek canlı renkli kalıyor (kural: neon yalnızca orada).
- `t3` (sunucu fetih testi) rastgele haritadan dolayı ara sıra kararsızdı; hedef karo arayışı genişletilerek düzeltildi, art arda koşularda geçiyor.

Testler: `t30` (yeni: palet, mat kural, kontrast, PLAYER_COLORS), `t31` (yeni: statik denetim, cam / yuvarlak köşe / konfeti geri dönmesin), `t25` (mağaza, prestij, damga), `t4`, `t5`, `t24`, `t29`, `t15`, `t3`.

## Revizyon 21 — Nokta atışı: Zafer Fırtınası, orman tonu, yazı tipi güvenlik ağı

**Ne değişti**
- **Zafer Fırtınası (gerçek fırtına):** eski konfeti döngüsü tamamen kalktı. Yeni `js/ui/Storm.js` ~4,7 sn'lik bir fırtına oynatır:
  - 5 çatallı **şimşek** üstten aşağı çakar (geniş mor parıltı + amber orta hat + sıcak beyaz çekirdek), her çakmada ekran flaşı ve hafif sarsıntı; açılışta uzaktan gümbürtü (kamera sarsıntısı).
  - 22 **rüzgâr çizgisi** soldan sağa ekranı baştan sona keser.
  - 52 amber / plazma moru **kıymık** rüzgârla sağa doğru çapraz savrulur, 16 **köz** ileri uçar.
  - Toplam 100 nesne (üst sınır 110), hepsi basit şekil, süre sonunda kendini yok eder. Palet yalnızca amber ve plazma moru. Hâlâ prestij ürün (1400 Jeton, Destansı). Efekt `shape: 'storm'`; ürün kimliği (`v:confetti`) aynı, eski satın almalar bozulmaz.
- **Orman / kamuflaj:** orman tonu `#1e3a26` → **`#1a2f33`** (koyu, mavimsi çam; doygunluk düşük, neon değil). Kendi toprağının orman üstündeki rengi ayrımı **ΔE 13 → ~20** (ova üstü 22, yaylada 25). Kamuflaj rengi (#4f6228) değişmedi. İstediğin `#1f3328` ölçüldü: yalnızca ΔE ~16 verdi, hedefe yetmedi; bu yüzden biraz daha mavimsi / koyu seçildi.
- **Yazı tipi güvenlik ağı:** açılışta `loadFonts()` stencil yazı tipini canvas ölçümüyle doğrular (Latin + Ğ ğ Ş ş İ ı Ö ö Ç ç Ü ü). Yüklenmemişse ya da tek bir harf bile eksikse **tüm başlıklar oyun boyunca Rajdhani (kalın)** ile yazılır; yarım yamalak karışık görünüm olmaz. Konsola tek satır uyarı düşer (`[VANTAGE] Stencil yazı tipi kullanılamıyor…`). Teko yedeği kaldırıldı (zincir artık Black Ops One → Rajdhani → sistem). Stencil yalnızca başlıklarda kalmaya devam ediyor.

**Elle test listesi**
- [ ] `bash setup.sh`, `npm run dev:all` yeniden başlat, sert yenile.
- [ ] Zafer Fırtınası'nı görmek için: mağazadan satın al (ya da test için Jeton ver), kuşan, bir maçı kazan. Şimşekler, yatay rüzgâr çizgileri, amber / mor parçacıklar, hafif sarsıntı var mı? Bitiş paneli okunuyor mu? Telefonda takılma var mı?
- [ ] Haritada orman bölgesi koyu mavimsi yeşil; kendi toprağın (zeytin kamuflaj) hemen seçiliyor mu? Rakip renkleri hâlâ ayırt ediliyor mu?
- [ ] Orman üstünde bina simgeleri ve ülke etiketleri okunuyor mu (orman koyulaştı).
- [ ] Başlıklarda stencil harfler: "ÇIKARMA", "ŞİFRE", "İLK MAÇ", "MAĞAZA", "ELENDİN", "ĞĞ üüö" gibi. Harf eksik / farklı yazı tipinden görünüyorsa söyle.
- [ ] Yedeği denemek için: tarayıcı geliştirici araçları → Network → `fonts.gstatic.com` isteklerini engelle (Block request domain), sayfayı yenile. Başlıklar Rajdhani kalın olmalı, konsolda uyarı görünmeli, oyun açılmalı.

**Bilinen sınırlar (dürüst liste)**
- Fırtınanın görünümü ve performansı gerçek telefonda görülmedi; 100 şekil + 5 şimşek grafiği hesapla sınırlandı ama düşük kademeli cihazda akıcılık ölçülmedi.
- Yazı tipi denetimi canvas ölçümüne dayanır ("eksik harf genel yazı tipine düşer" varsayımı); sahte ölçümle test edildi, gerçek tarayıcıda ilk kez sizin telefonunuzda çalışacak. Çalışmazsa kötü senaryo: stencil yerine Rajdhani görürsünüz (oyun bozulmaz).
- Yavaş ağda yazı tipi 2,5 sn içinde inmezse o oturum Rajdhani başlıklarla açılır; sonradan stencile dönmez (sayfayı yenilemek gerekir).
- Orman artık daha koyu: koyu zeminde bazı yazı dış çizgileri ve ince çizgiler daha az öne çıkabilir (gözle doğrulanmadı).
- Mağazadaki "Zafer Fırtınası" önizleme kartı hâlâ yalnızca renk paletini gösterir; animasyonu önizlenemez, yalnızca maç sonunda oynar.
- `t21` testinde "lobbyRejected" konsol hatası eskiden beri var (test sahnesi sahte); testin sonucunu etkilemiyor.

Testler: `t32` (yeni: fırtına planı + sahne, orman ΔE, yazı tipi algılama ve yedek), `t30` / `t31` (yazı tipi ve şekil beklentileri güncellendi), `t14` (tüm zafer temaları HUD üzerinden oynar).

## Revizyon 22 — Güvenlik (1. Aşama): IP sınırı, hız sınırı, bağlantı seli koruması, oda yedeği

**Ne değişti**
- **IP başına hesap sınırı:** aynı ağdan 24 saatte en çok **5 yeni hesap** açılır (IPv6'da /64 bloğu tek sayılır). Altıncıda "Bu ağdan bugün çok fazla yeni hesap açıldı…" uyarısı çıkar ve hesap OLUŞTURULMAZ. Var olan hesaplar etkilenmez, aynı hesapla istediğin kadar giriş yapabilirsin. IP bilinmiyorsa kimse engellenmez. **Yerel / Codespaces / özel ağ adresleri (127.x, 10.x, 172.16-31.x, 192.168.x, ::1, fc00::/7 …) "bilinmeyen" sayılır ve ASLA sınırlanmaz**; yani kendi testlerinde ne kadar hesap açarsan aç takılmazsın. IP'ler diske ham yazılmaz (tuzlu özet, `ipguard.json`).
- **Yanlış anahtar denemeleri:** aynı IP'den 10 dakikada 30 başarısız giriş → 5 dakika boyunca o IP'den giriş reddedilir (`rate_limited`). Paylaşılan mobil ağlarda meşru kullanıcı kilitlenmesin diye bilerek cömert.
- **Olay hız sınırları:** `account:hello` bağlantı başına 10/dk, `account:claim` hesap başına 20/dk, mağaza satın alma 30/dk, kuşanma 60/dk, `lobby:join` ve `session:resume` bağlantı başına 12/dk. Aşınca "çok hızlı" yanıtı döner, sunucu etkilenmez.
- **Bağlantı seli koruması:** bir bağlantı saniyede 80'den fazla olay yollarsa bağlantı kesilir. Paket boyutu sınırı 100 KB.
- **Oda yedeği (Room Snapshot):** oynanan maçlar her **10 sn'de bir** (ve güvenli kapanışta) `rooms.json` dosyasına yazılır. Sunucu yeniden başlarsa maç geri yüklenir: harita, binalar, asker, altın, ittifaklar, uçuştaki bombalar, bekleme süreleri, AI komutanları. Oyuncular `session:resume` ile aynı koltuğa döner, 45 sn içinde dönmeyenin yerine AI devralır, sonradan dönen geri alır. Maç bitince yedek hemen silinir (çökme sonrası çift ödül olmaz). 10 dakikadan eski, bozuk veya herkesin kendi isteğiyle ayrıldığı yedekler yok sayılır; bozuk bir oda diğerlerinin yüklenmesini engellemez.

**Elle test listesi**
- [ ] `bash setup.sh` çalıştır, `npm run dev:all` yeniden başlat.
- [ ] Normal oyun etkilenmiyor mu: giriş, lobi, maç, mağaza, kuşanma. Hiçbir yerde "çok hızlı" uyarısı çıkmamalı.
- [ ] **Sunucu yeniden başlatma testi (en önemlisi):** iki cihazla (ya da tarayıcı sekmesiyle) bir maç başlat, birkaç saldırı yap. Sunucuyu Ctrl+C ile durdurup yeniden başlat (`npm run dev:server` kullanıyorsan bir sunucu dosyasını kaydetmek de aynı işi yapar; günlükte "Yedekten geri yüklendi" satırı). Oyuncular yeniden bağlanınca aynı maçta, aynı toprakla devam etmeli. Bir oyuncu hiç dönmezse ~45 sn sonra toprağı AI'ya geçmeli.
- [ ] Sunucuyu `kill -9` ile aniden öldür (güvenli kapanış olmadan): en çok son ~10 sn'lik ilerleme kaybolmalı, maç yine geri gelmeli.
- [ ] Maç bittikten sonra sunucuyu yeniden başlat: biten maç geri gelmemeli, `rooms.json` silinmiş olmalı.
- [ ] **Kendi testlerin engellenmiyor mu:** Codespaces'te (ya da yerelde) veri temizleyip / başka cihazdan 6'dan fazla yeni hesap aç. Hiçbirinde "çok fazla yeni hesap" uyarısı çıkmamalı (özel adres = sınırsız).
- [ ] IP sınırının kendisini görmek için (isteğe bağlı): bir terminalde `VANTAGE_TRUST_PROXY_HOPS=1 VANTAGE_ACCOUNTS_PER_IP=2 npm run server`, başka bir terminalde proje klasöründen şunu çalıştır:
  `node --input-type=module -e "import { io } from 'socket.io-client'; for (let i = 1; i <= 3; i++) { await new Promise((done) => { const s = io('http://localhost:3000', { transports: ['websocket'], extraHeaders: { 'x-forwarded-for': '203.0.113.9' } }); s.on('connect', () => s.emit('account:hello', {})); s.on('account:state', (m) => { console.log(i, m.ok ? 'hesap açıldı' : 'reddedildi: ' + m.reason); s.close(); done(); }); }); } process.exit(0);"`
  Beklenen çıktı: `1 hesap açıldı`, `2 hesap açıldı`, `3 reddedildi: ip_limited`. (Sunucuyu yeniden başlatırsan sayaç dosyada kaldığı için aynı IP'yle yeniden denemek için `server/data/ipguard.json` dosyasını sil.)
- [ ] **Render'da bir kez:** `VANTAGE_LOG_IP=1` ile aç, telefondan bağlan, günlükte `kullanılan=` değerinin senin gerçek IP'n olduğunu doğrula, sonra kapat. Değilse `VANTAGE_TRUST_PROXY_HOPS` değerini düzelt. `kullanılan=yok (özel / bilinmeyen adres…)` görürsen sunucu gerçek IP'yi bulamıyor demektir: oyun bozulmaz ama IP sınırı o bağlantılar için uygulanmaz.
- [ ] Render'da kalıcı disk bağlı mı (`VANTAGE_DATA_DIR`)? Değilse yeniden dağıtımda hem hesaplar hem oda yedeği silinir.

**Bilinen sınırlar (dürüst liste)**
- Render'daki `X-Forwarded-For` sıra sayısı (hop) gerçek ortamda doğrulanmadı. Yanlış değer sınırı etkisizleştirir ya da bozar: proxy'nin iç adresi görünürse sınır uygulanmaz (bilerek açık bırakılır), proxy'nin GENEL adresi görünürse herkes tek IP sayılır ve 5 hesap sınırı tüm oyunculara birlikte uygulanır, fazla hop verilirse sahte başlık kabul edilir. Yukarıdaki `VANTAGE_LOG_IP` testi bu yüzden şart.
- Aynı ağdaki gerçek insanlar (okul, ofis, kafe, operatör NAT'ı) aynı IP'yi paylaşır; günde 5 yeni hesap sınırı onları da etkileyebilir. Gerekirse `VANTAGE_ACCOUNTS_PER_IP` yükseltilir. VPN kullanan kötü niyetli biri sınırı yine aşabilir; bu önlem sadece toplu hesap açmayı yavaşlatır, tamamen engellemez.
- Oda yedeği çökmede en çok ~10 sn'lik ilerlemeyi kaybeder; güvenli kapanışta (SIGTERM) kayıp ~0.
- Yedeğe yazılmayanlar: yoldaki **deniz çıkarmaları ve cephe derinliği** (iniş yapmakta olan askerler sahibine iade edilir, cephe ortak sınırdan yeniden kurulur, yani saldırının tam ilerleme şekli birebir aynı olmaz), bekleyen olay kuyrukları, AI'nın rastgele sayı üreteci (yeni tohum; AI kararları farklılaşır).
- Derecelide (Ranked) 45 sn içinde dönmeyen oyuncu, AI devraldığı için ayrılma cezasını alır.
- Yukarıdaki `socket.io-client` ile IP sınırı deneme komutu gerçek sunucuda çalıştırılmadı (burada gerçek socket.io yok, testler sahte sunucuyla yapıldı); çalışmazsa söyle, komutu düzeltirim.
- Geri yükleme yalnızca sahte soketlerle ve birim testleriyle denendi; gerçek Render yeniden başlatması ve gerçek telefon ilk kez sizin testinizde görülecek.
- Hesaplar hâlâ tek JSON dosyasında (yüksek oyuncu sayısında gerçek veritabanı gerekir).
- Oda yedeği kalıcı disk ister; diski olmayan ortamda yedek de yeniden başlatmayla gider (bu durumda özellik zararsız ama işe yaramaz).

Testler: `t33` (yeni: IP normalizasyonu, X-Forwarded-For, özel / loopback adresler sınırsız, hız sınırlayıcı, IP hesap sınırı ve kalıcılığı, gizlilik, sunucu entegrasyonu, bağlantı seli), `t34` (yeni: yedek al / yükle denkliği, bozuk veri, dosya deposu, sunucuyu yeniden başlatma ve oyuncunun geri dönüşü, AI devri, biten maçta yedek silinmesi). Mevcut sunucu ve istemci testlerinin tamamı hâlâ geçiyor.

## Revizyon 23 — Görevler ve Başarımlar (2. Aşama): sayaç motoru, günlük görevler, başarımlar

**Ne değişti**
- **Sayaç motoru (sunucu):** her insan oyuncu için maç boyunca şu sayaçlar SUNUCUDA tutulur: fethedilen karo, **isabet eden** bomba, yıkılan düşman binası, inşa edilen bina, kabul edilen eylem. Sayaçlar oyun sisteminin ürettiği karo değişimlerinden, savaş olaylarından ve sunucunun kabul ettiği eylemlerden gelir; istemcinin gönderebileceği hiçbir sayı yok (ödül toplarken istemci yalnızca `{ kind, id }` yollar). Maç bitince sayılan maçlar hesabın kalıcı sayaçlarına (maç, zafer, karo, bomba, yıkım, inşa, tek maçtaki en iyiler) ve günlük görev ilerlemesine işlenir.
- **Hangi maç sayılır (hile / çiftleme önleme):** oyuncu en az **5 dakika hayatta** kalmış, en az **8 kabul edilmiş eylem** yapmış, maçta en az **20 oyuncu (insan + AI)** ve en az **1 insan** olmalı. Maçtan ayrılan, AI'ya devredilen ya da terk edilen (abandoned) maç sayılmaz. Bir maçtan en çok 10.000 karo / 15 bomba / 60 yıkım / 40 bina sayılır (tek maçla şişirmeyi önler). Sayılmayan maçta bitiş ekranında nedeni yazar ("5 dk hayatta kalmalısın", "daha çok eylem yap", "az oyuncu"). Tüm eşikler tek yerde: `js/data/quests.js` → `QUEST_RULES`.
- **Günlük görevler:** menüde yeni **GÖREVLER** düğmesi (MAĞAZA'nın yanında, toplanacak ödül varsa `GÖREVLER (n)` ve yeşil). Her gün Türkiye saatiyle gece yarısı yenilenen **3 görev: KOLAY, ORTA, ZOR** (herkese aynı, aynı sayaç iki görevde tekrarlanmaz). Hepsi tamamlanınca günlük toplam **7 Jeton + 105 XP** (Revizyon 24'te Jeton 15 → 7'ye düşürüldü). Ödülü **TOPLA** düğmesiyle sen alırsın; sunucu tamamlandığını doğrular, çift toplama olmaz.

| Zorluk | Görev havuzu |
|---|---|
| KOLAY (1 Jeton + 15 XP) | 1 maç tamamla, 800 karo fethet, 3 bina inşa et, 2 düşman binası yık |
| ORTA (2 Jeton + 30 XP) | 2 maç tamamla, 2.000 karo fethet, 6 bina inşa et, 4 düşman binası yık, 1 bomba isabet ettir |
| ZOR (4 Jeton + 60 XP) | 1 maç kazan, 4.000 karo fethet, 2 bomba isabet ettir, 8 düşman binası yık, 3 maç tamamla |

- **Başarımlar (16 kalıcı hedef):** GÖREVLER ekranında ikinci sekme. Her başarım tek seferlik Jeton verir; bazıları ayrıca **özel kozmetik** açar (mevcut kozmetik altyapısı: ürün satılmaz, başarım toplanınca "kazanılan" listesine girer, mağazada LİMİTLİ rozetiyle ve "Başarım: …" yazısıyla görünür; kimlik / harita sekmelerinden kuşanılır). Toplam tek seferlik Jeton: 381.

| Başarım | Hedef | Jeton | Kozmetik |
|---|---|---|---|
| İlk Adım | İlk maçını tamamla. | 3 | — |
| Cephe Çırağı | 10 maç tamamla. | 8 | — |
| Yüzüncü Maç | 100 maç tamamla. | 30 | Unvan: Yüzler Komutanı |
| On Zafer | 10 maç kazan. | 15 | — |
| Zafer Koleksiyoncusu | 50 maç kazan. | 40 | Amblem: Şeref Nişanı |
| Toprak Açlığı | Toplam 50.000 karo fethet. | 20 | — |
| Büyük Yürüyüş | Tek maçta 6.000 karo fethet. | 20 | Saldırı İzi: Yanık Toprak İzi |
| Yıkım Ustası | Tek maçta 10 bina yık. | 20 | Unvan: Yıkım Ustası |
| Bombardıman | Tek maçta 3 bomba isabet ettir. | 15 | — |
| Cephanelik | Toplam 50 bomba isabet ettir. | 30 | Amblem: Harp Başlığı |
| Müteahhit | Toplam 150 bina inşa et. | 20 | Sınır: Tahkimat |
| Hâkimiyet | Bir maçı haritanın %50'sine sahip bitir. | 25 | Unvan: Hâkim |
| Mareşal Rütbesi | XP rütben Mareşal'e (Seviye 16) ulaşsın. | 10 | — |
| Ranked Mareşal | Ranked'de Mareşal ligine ulaş. | 80 | Amblem: Mareşal Yıldızı |
| Derece Avcısı | Ranked'de 5 maç kazan. | 20 | — |
| Düzenli Asker | 30 günlük görev ödülü topla. | 25 | Sınır: Nöbetçi Hattı |

- **Oda yedeği:** sayaç defteri de oda yedeğine yazılır; sunucu maç ortasında yeniden başlarsa sayaçlar korunur.
- **Eski hesaplar:** mevcut maç / zafer sayacı başarım sayacına aktarılır (ilerleme sıfırlanmaz). Karo, bomba, yıkım, inşa sayaçları 0'dan başlar.

**Elle test listesi**
- [ ] `bash setup.sh` çalıştır, `npm run dev:all` yeniden başlat. Menüde MAĞAZA'nın yanında **GÖREVLER** düğmesi görünmeli (iki yarım genişlikli düğme aynı satırda, taşma yok).
- [ ] GÖREVLER'e gir: 3 kart (KOLAY / ORTA / ZOR), her birinde ilerleme çubuğu, `0 / hedef`, ödül yazısı ve sağda `%0`. Üstte "Yenilenmesine … • Türkiye saati" geri sayımı akmalı. Geri düğmesi menüye dönmeli.
- [ ] **BAŞARIMLAR** sekmesi: 16 kart, kaydırılabilir, tamamlanmış ve alınmamış olanlar en üstte. Kaydırırken yanlışlıkla TOPLA'ya basılmamalı.
- [ ] **Gerçek maç testi:** bir maçta 5 dakikadan uzun hayatta kal, en az birkaç saldırı yap ve bina kur. Maç bitince bitiş ekranında altın renkli satır çıkmalı ("Görev ilerledi" / "Görev tamamlandı!" / "Başarım tamamlandı!"). GÖREVLER'de sayaçlar artmış olmalı.
- [ ] 5 dakikadan önce bitirdiğin ya da hiç eylem yapmadığın maçta "Maç görev saymadı (…)" satırı çıkmalı ve sayaçlar DEĞİŞMEMELİ.
- [ ] Maçtan **kendi isteğinle ayrıl** (ya da bağlantıyı kes ve AI devralsın): o maç hiçbir sayaca eklenmemeli.
- [ ] Tamamlanan görevde **TOPLA**'ya bas: Jeton ve XP gelmeli, ses çalmalı, kart `ALINDI` olmalı; tekrar basılamamalı. Sekmede ve menü düğmesindeki sayı azalmalı.
- [ ] Başarım toplayınca kozmetik açılmalı: ilgili sekmede (ör. KİMLİK → UNVAN) ürün "kazanıldı" görünmeli ve kuşanılabilmeli.
- [ ] **Gece yarısı:** Türkiye saatiyle 00:00'dan sonra GÖREVLER ekranını aç (ya da açıkken bekle): yeni 3 görev ve sıfırlanmış sayaçlar gelmeli. Ekranda açıkken en geç ~15 sn içinde yenilenir.
- [ ] Sunucuyu yeniden başlat: ilerleme, toplanmış başarımlar ve açılan kozmetikler korunmuş olmalı (hesap dosyasında `progress` alanı).
- [ ] Kendi hesabında hile denemesi (isteğe bağlı): tarayıcı konsolundan sahte bir ilerleme göndermeye çalış; sunucu `not_complete` dönmeli.

**Bilinen sınırlar (dürüst liste)**
- **Eşikler gerçek insan oyunuyla ayarlanmadı.** Görev hedefleri yalnızca AI komutanlarla yapılan simülasyondan türetildi (4 maç x 60 komutan, 15 dk). AI hiç bomba atmadığı için bomba hedefleri (1 / 2 bomba, "tek maçta 3 bomba", "50 bomba") TAHMİNDİR; karo ve yıkım hedefleri de gerçek oyuncu davranışından farklı çıkabilir. İlk haftada oyuncular çok kolay ya da imkânsız bulursa tüm sayılar `js/data/quests.js` içinde, tek yerde değişir.
- **"Botlarla çiftleme" koruması sınırlı.** Her maç zaten ~60 oyuncuyla (3 insan + 57 AI gibi) kurulduğu için "en az 20 oyuncu" şartı pratikte hep sağlanır; asıl koruma **5 dk hayatta kalma + 8 eylem + maçı bırakmama** kuralıdır. Şartı "en az 2 insan" yapmak (`minHumans: 2`) çok oyunculu maç şartı getirir ama tek başına oynayanlar ve oyuncu az olan saatlerde kimse görev ilerletemez; bu yüzden 1 bıraktım. İki hesabın kendi aralarında maç kurup karşılıklı kazanması (win trading) bu kurallarla engellenmez; bunun için ayrıca hesap / IP analizi gerekir.
- **Bomba yalnızca bir şeye isabet ederse sayılır;** SAM'a takılan ya da boşa giden bomba sayılmaz. Bomba görevleri bu yüzden zor hissedilebilir.
- **Toplanmayan görev gece yarısı silinir** (tamamlanmış olsa bile). Otomatik toplama yok; oyuncu TOPLA'ya basmayı unutursa o günün ödülü gider. Gece yarısını geçerek biten maç yeni günün sayacına yazılır.
- **Ücretsiz Jeton geliri artıyor (Revizyon 24'te kısıldı).** Önceki ücretsiz kaynaklar günde ortalama ~10,7 Jeton (giriş ödülü ort. ~4,7 + maç bonusu en çok 6) idi; görevler artık +7 ekliyor (toplam ~17,7 / gün, ~1,65 kat; ayda ~210 Jeton ≈ 1,75 adet $0.99 paket değeri). Başarımlar tek seferlik +381 Jeton (değişmedi). Gerekirse `QUEST_TIERS` değerlerini düşür.
- **XP eğrisi Revizyon 24'te uzatıldı** (Mareşal'e toplam 2.555 → 7.027 XP). Günlük görev XP'si (105) artık son rütbeye kadar anlamlı kalır; ayrıntı ve sınırlar Revizyon 24'te.
- **Eski hesaplar anında ilerler:** 100+ maç oynamış bir hesap "Yüzüncü Maç"ı, Mareşal XP'li hesap "Mareşal Rütbesi"ni ilk girişte tamamlanmış görür (toplanabilir).
- **Ranked maçlar da aynı kurallarla sayılır** (ayrı sayaç yok). Ranked'e özel görev yok.
- **Arayüz yalnızca sahte Phaser ile test edildi.** Yerleşim, dokunma ve kaydırma gerçek telefonda ilk kez sizin testinizde görülecek; çok küçük ekranlarda (ör. 568x320) kart metinleri sıkışabilir.
- **GÖREVLER ekranı gece yarısı yenilemesini `account:hello` ile ister;** bu olay bağlantı başına dakikada 10 ile sınırlı olduğundan ekran en fazla 15 sn'de bir sorar.
- Sayaçlar maç bitince hesaba yazılır: sunucu çökerse ve oda yedeği geri gelmezse o maçın ilerlemesi kaybolur.

Testler: `t35` (yeni: görev havuzu bütünlüğü, günün görevleri deterministik / çeşitli / farklı sayaçlar, başarımlar ve kozmetik bağları, durum yardımcıları, "ach" kazanma), `t36` (yeni: MatchLedger, gerçek Combat ile bomba isabeti ve yıkım sayacı, maç şartları ve sınırlar, sayaç tavanları, gün değişimi, eski hesap tohumlama, bozuk veri onarımı, ödül toplama: çift toplama / bilinmeyen kimlik / sahte alanlar, kalıcılık, sahte soketlerle gerçek maçtan ödüle uçtan uca akış, AI'ya devredilen oyuncuya sayaç yazılmaması, oda yedeğinde defter), `t37` (yeni: GÖREVLER ekranı, TOPLA akışı, kaydırma, yeniden boyutlandırma, menü düğmesi, maç sonu satırı). `t13`, `t16`, `t25` yeni kozmetik türü ve menü düğmesi için güncellendi. Mevcut sunucu ve istemci testlerinin tamamı hâlâ geçiyor.

## Revizyon 24 — Ekonomi düzeltmeleri + Bina Yükseltme (3. Aşama)

> **Not (Revizyon 27):** Bu bölümdeki **bina seviyesi / yükseltme** sistemi Revizyon 27'de TAMAMEN kaldırıldı (yerine sınırsız yığma geldi, aşağıda en sonda). Ekonomi düzeltmeleri (Jeton, XP eğrisi) geçerli kalır.

**A) İki ekonomik düzeltme (2. Aşama'daki zayıflıklar)**
- **Ücretsiz Jeton kısıldı.** Görev ödülü KOLAY / ORTA / ZOR: 3 / 5 / 7 → **1 / 2 / 4 Jeton**. Günlük toplam **15 → 7 Jeton** (istediğin 5-10 aralığı); XP ödülleri aynı (15 / 30 / 60). Ücretsiz Jeton: günde ~10,7 → ~17,7 (ayda ~210 Jeton ≈ 1,75 adet $0.99 paketi; önceki 450'ydi).
- **XP eğrisi uzatıldı.** `XP_CURVE` çarpanı 1,22 → **1,34**. Mareşal'e toplam XP **2.555 → 7.027 (×2,75)**, Seviye 10 (Ranked) 680 → **1.142 XP**. İstediğin "+%50 / +%100" aralığının DIŞINA çıktım, çünkü +%100 (5.110 XP) ile mükemmel bir oyuncu (her maç kazan, 20 dk, %60 harita ≈ 640-680 XP) Mareşal'e **~8 maçta** ulaşıyordu; hedefin "10 maçta ulaşılmasın" idi. Bir maçın üst sınırı 680 XP olduğundan 10 x 680 = 6.800 < 7.027.

| Oyuncu tipi | XP / maç | Seviye 10 (Ranked) | Mareşal (önceki → şimdi) |
|---|---|---|---|
| Çaylak (6 dk, %1) | 120 | 10 maç | 22 → **59 maç** |
| Orta (10 dk, %3) | 196 | 6 maç | 14 → **36 maç** |
| İyi (15 dk, %8) | 304 | 4 maç | 9 → **24 maç** |
| Çok iyi (20 dk, %20) | 440 | 3 maç | 6 → **16 maç** |
| Mükemmel (hep kazan, %60) | 640 | 2 maç | 4 → **11 maç** |

**B) Bina Yükseltme**
- **Nasıl çalışır:** Şehir, Fabrika ve Savunma Karakolu **3 seviyelidir** (yeni bina Seviye 1 kurulur). Haritada **kendi binana dokununca** sol üstte kart açılır: bina adı, `SEVİYE n/3`, şimdiki / sonraki etki, bedel ve **YÜKSELT • bedel** düğmesi (altın yetmezse pasif, Seviye 3'te `EN YÜKSEK SEVİYE`). Seçili bina 2x2 / 3x3 çerçeveyle işaretlenir; Seviye 2-3 binaların altında **2-3 altın nokta** görünür. SAM, Liman ve Füze Silosu yükseltilemez (yalnızca bilgi kartı).
- **Kurallar (sunucu doğrular):** yalnızca kendi binan; altın yeterli olmalı; en yüksek seviyede reddedilir. Bina **yıkılırsa ya da bir karosu fethedilirse seviyesi sıfırlanır** (yeniden kurulan bina Seviye 1'dir; fetheden seviyeyi devralmaz). Yükseltme, yeni bina **fiyat merdivenini artırmaz** (merdiven yalnızca bina SAYISINA bakar).

| Bina | Seviye 1 | Seviye 2 | Seviye 3 |
|---|---|---|---|
| Şehir (kapasite) | +25K | +50K (bedel **50K** altın) | +75K (bedel **80K** altın) |
| Fabrika (altın/dk) | 15K | 24K (bedel 40K) | 34K (bedel 50K) |
| Savunma Karakolu | menzil 6 • kayıp 3x | menzil 7 • 4x (bedel 20K) | menzil 8 • 5x (bedel 32K) |

  Değerler o seviyedeki TOPLAM etkidir (Şehir S3 = tek başına +75K). Karakollar üst üste binerse menzildeki **en güçlü** olan geçerlidir (çarpanlar çarpılmaz). Tüm sayılar tek yerde: `js/config.js` → `BUILDING_UPGRADES`.
- **"Yükseltme yeni binadan cazip" ölçümü** (testle kilitli: her yükseltme basamağı, aynı türden 2. yeni binanın fiyatından ucuz):

| Bina | Yükseltme | Aynı iş için yeni bina |
|---|---|---|
| Şehir | 50K → +25K (2,00 K/K) · 80K → +25K (3,20 K/K) | 2. şehir 81K → +25K (3,24 K/K) |
| Fabrika | S2 geri ödeme 4,44 dk · S3 5,00 dk | 2. fabrika 5,13 dk · 3. 7,20 dk · 4. 10,07 dk |
| Karakol | 20K · 32K | 2. karakol 35K (yalnızca 3x ve menzil 6) |

- **Denge simülasyonu.** (1) Savaşsız ekonomi modeli, açgözlü yatırımcı, 3 karo senaryosu: orta senaryoda **4 fabrika tam yükseltmeli** gelir dk 5: 78K / dk 10: **164K** / dk 22: 178K altın/dk (yükseltmesiz: 65K / 88K / 102K, yani en çok ~+%86); 22 dk'da toplam yatırım 751K (yükseltmesiz 391K), net kazanç farkı ~+800K altın. (2) 60 AI Komutanlı tam maç, 16 tohum, üç grup (kontrol / fabrika kuran / fabrika kurup yükselten): dk 10'da hayatta kalma %43 / %39 / %41 — yükseltme tek başına hayatta kalmayı bozmuyor. 22. dk'da yükseltmeli grubun ortalama karosu daha yüksek (179 / 90 / 70) ama o ana yalnız ~%10 komutan (8 kişi/grup) hayatta kaldığı için bu fark istatistiksel olarak anlamsızdır.
- **Teknik:** yükseltme ağda yeni bir alan açmaz; mevcut bina kaydına paketlenir (`kod | ((seviye-1) << 3)`; Seviye 1 düz koddur). Eski oda yedekleri ve eski kayıtlar Seviye 1 olarak yüklenir. Yeni sunucu olayı: `action:upgrade { tile }`.

**Elle test listesi**
- [ ] `bash setup.sh`, `npm run dev:all`. Maça gir, **Şehir** kur (altın yeter), şehre dokun: kart `Şehir`, `SEVİYE 1/3`, `Şimdi: Kapasite +25K`, `Sonra: Kapasite +50K`, `YÜKSELT • 50.0K`. Seçim çerçevesi 3x3 alanı sarmalı.
- [ ] Altın 50K'nın altındayken düğme soluk; altın yetince canlı. YÜKSELT'e bas: "Şehir Seviye 2'ye yükseltildi.", altın tam 50K düşmeli, üst çubuktaki asker kapasitesi 25K artmalı, bina altında 2 nokta çıkmalı, kart hemen `SEVİYE 2/3` ve `80.0K` göstermeli.
- [ ] Seviye 3'te kart `EN YÜKSEK SEVİYE`, düğme pasif. Kapasite toplamı: 50K + 75K.
- [ ] **Fabrika:** yükseltince üst çubuktaki dakikalık gelir +9K (S2) ve +10K (S3) artmalı.
- [ ] **Savunma Karakolu:** kartta menzil / çarpan; S3'te rakibin karakolun yakınındaki karolara saldırısı çok daha pahalı olmalı (taktik şeridi "hedefin ~%…'i" yüksek çıkar).
- [ ] **Seviye sıfırlanır:** seviye 2-3 bir binanın bir karosunu rakip fethetsin (ya da bombayla yık): bina kalkar; yeniden kurulursa Seviye 1 olur, nokta yok.
- [ ] Rakibin binasına dokun: eski düşman kartı (SALDIR / İTTİFAK), YÜKSELT yok. SAM / Liman / Silo'ya dokun: bilgi kartı, düğme yok.
- [ ] Sunucuyu yeniden başlat (oda yedeği): maç ortasında seviyeler korunmalı.
- [ ] Ekonomi: görevlerden günlük en çok 7 Jeton; XP çubuğu eskisinden çok daha yavaş dolmalı (Revizyon 25 sonrası Seviye 10 = 1.297 XP).

**Bilinen sınırlar (dürüst liste)**
- **AI Komutanlar bina yükseltmez** (ve hiç Fabrika kurmaz). İnsan oyuncular bu sistemi AI'ya karşı ek avantaj olarak kullanır; AI'ya yükseltme öğretmek ayrı bir iş. Simülasyonlardaki "yükseltici" davranışı test amaçlı eklenmiş vekil ajandır, oyunda yoktur.
- **Şehir Seviye 3 yalnızca marjinal cazip:** 80K → +25K (3,20 K/K), 2. şehir ise 81K → +25K (3,24 K/K). S2 net cazip (50K), S3 neredeyse başa baş. Fabrika S3 de (5,00 dk) 2. fabrikadan (5,13 dk) az farkla iyi. Sayıları senin verdiğin için dokunmadım; S3'ü belirgin cazip yapmak istersen Şehir S3 bedelini ~65-70K'ya çek.
- **Fabrika geliri güçlü büyüyor:** 4 fabrika tam yükseltmeli iken ~+%86 gelir. Çok bulursan `BUILDING_UPGRADES.FACTORY` içindeki 24K / 34K değerlerini düşür (`t38` her yükseltme basamağının 2. yeni binadan ucuz olmasını ve fabrika geri ödemesinin 2. fabrikadan kısa olmasını denetler; değerleri düşürürsen o test bilerek kırılır, eşiği birlikte güncelle).
- **Karakol S3 (5x, menzil 8) sert:** tek bir S3 karakol ~200 karoluk bölgede saldırı maliyetini 5 katına çıkarır. Gerçek oyuncu davranışıyla denenmedi; saldırgan karakolu bomba ya da bir karosunu fethederek yıkabilir (yatırım tamamen gider).
- **Yatırım riski büyüdü:** 3x3 Şehrin TEK karosunu fethetmek bütün binayı yıkar (bu kural eskiydi); S3 Şehir 195K'lık yatırım demektir. Arayüzde uyarı yok; oyuncular şehri sınırdan uzak kurmalı.
- **Eski istemci uyumsuz:** sunucu paketlenmiş değer gönderir (Seviye 2-3 = kod + 8 / 16). Güncellenmemiş eski bir uygulama Seviye 2-3 bir binayı oyun başında (anlık görüntüde) HİÇ çizmez, sonradan yükseltilen binayı ise Seviye 1 görünümünde bırakır. Mağaza sürümü ve sunucu birlikte yayınlanmalı.
- **XP eğrisi notları (Revizyon 25'te çözüldü):** bu sürümde reklamla XP x2 ve günlük görev XP'si hesaba katılmamıştı; ayrıca eğri yükselince 680-1.141 XP arası hesaplar Seviye 10'dan düşüp Ranked'i yeniden kilitliyordu. Revizyon 25 ikisini de giderdi (aşağıya bak).
- **Seviye noktaları küçüktür;** çok uzaklaştırınca görünmez. Kart ve düğme metinleri yalnızca sahte Phaser ve karakter sayısıyla denendi; gerçek telefonda ilk kez sizin testinizde görülecek.
- Başarım Jetonu (tek seferlik 381) ve günlük giriş / reklam ödülleri değişmedi.

Testler: `t38` (yeni, sunucu: tablolar ve cazibe kuralı, harita seviye / paketleme / sayaçlar / dışa-içe aktarma / eski yedek, kapasite, gelir, karakol menzili ve çarpanı, `_tileLoss` ile gerçek kayıp, `Economy.upgrade` reddetme nedenleri, delta yönlendirme, oda yedeği, gerçek maç: `action:upgrade` ağ yolu, fetihte seviye sıfırlanması, hız sınırı), `t39` (yeni, istemci: paketli delta, `upgradeInfo` / `requestUpgrade`, Türkçe bildirimler, bina seçimi, kart ve YÜKSELT, seçim çerçevesi, seviye noktaları). `t4`, `t8`, `t9`, `t35` yeni XP eğrisi ve görev ödülüne göre güncellendi. Mevcut sunucu ve istemci testlerinin tamamı geçiyor; ayrıca 60 AI'lı simülasyon ve rastgele yükseltme / yerleştirme karıştırma testinde (seviye ve sayaç değişmezleri) sorun çıkmadı.

---

## Revizyon 25 — 3 düzeltme + Sezon Sistemi (4. ve son aşama)

**A) Üç düzeltme**

1. **Yükseltme ve yeni bina dengesi (bilinçli tasarım).** Yükseltme fiyatları ve verimi **değiştirilmedi**: yükseltme, aynı işi yapan yeni binayla neredeyse aynı seviyede. Amaç oyuncuya gerçek bir seçim bırakmak: **"Yayılayım mı (yeni bina), tek noktada mı güçleneyim (yükselt)?"** Önceki bölümdeki "S3'ü cazip yap / fabrikayı kıs" önerilerim geri alındı; `config.js` yorumu ve `t38` bunu "yakın denge" olarak adlandırıyor (sayılar aynı: fabrika geri ödemesi 4,44 / 5,00 dk ve 2. fabrika 5,13 dk; şehir 2,00 / 3,20 ve 2. şehir 3,24 K/K).
2. **Ranked kilidi kalıcı.** Hesaba `hasUnlockedRanked` bayrağı eklendi; Seviye 10'a ulaşılınca `true` olur ve bir daha **asla** `false` olmaz. Hem sunucu lobi kapısı hem menü düğmesi bayrağa bakar (kural tek yerde: `config.js` → `rankedAccess(acc)`; yalnızca kesin `true` ya da XP ≥ Seviye 10 geçerli).
   - **Eski hesap göçü (tek sefer):** alan hiç yoksa hesap Ranked'i açmış sayılır eğer `rankedMatches > 0` ya da `xp ≥ 680` (eski eğride Seviye 10) ya da şu anki eğride zaten Seviye 10 ise. Böylece Revizyon 24'te eğri yükselince kilidi geri kapanan hesaplar düzelir.
3. **Reklam XP x2 yeni hesaba dahil.** `XP_CURVE.multiplier` 1,34 → **1,37**. Yeni değerler: **Seviye 10 = 1.297 XP**, **Mareşal = 9.033 XP** (son basamak 2.462). Kural (testle kilitli): bir maçın üst sınırı 680 XP; günde 3 maç reklam / Destekçi x2 alırsa 3 x 1.360 + 7 x 680 + günlük görev XP'si 105 = **8.945 < 9.033**. Yani **en iyi oyuncu bile reklam x2 ve görev XP'siyle dahi 10 maçta Mareşal olamaz.**

**B) Sezon Sistemi**

- **Takvim:** aylık sezon, **Türkiye saatiyle (UTC+3) ayın 1'i 00:00'da başlar**, ayın son günü 24:00'te biter. Sezon numarası takvimden hesaplanır (saklanmaz): `js/data/season.js` → `SEASON_RULES.epochMonth` = `2026-12` → **Aralık 2026 = Sezon 1: "Büyük Fetih"**, Ocak 2027 = Sezon 2... Sezon 2 ve sonrası için içerik tanımlanmadığından yedek hat (yalnızca Jeton) ve yer tutucu ad kullanılır; oyun çökmez (bkz. sınırlar). Sezon uzunluğu ay uzunluğudur (28-31 gün).
- **Sezon XP (normal XP'den bağımsız):** rütbe, Ranked kilidi ve reklam x2 etkilenmez.

| Kaynak | Sezon XP |
|---|---|
| Sayılan her maç (katılım) | +30 |
| Maçı kazanmak (1. olmak) | +120 |
| Fethedilen her %1 toprak | +2 (en çok +60 = %30 toprak) |
| Günlük görev TOPLANINCA (kolay / orta / zor) | +20 / +40 / +80 |

  Maçtan gelen Sezon XP'si **günde en çok 600** ile sınırlı (görev XP'si bu sınıra girmez). Yalnızca sayılan maçlar (en az 5 dk hayatta kalıp aktif oynamak) Sezon XP verir; hile / terk edilen maç vermez. Bir maçın en çok değeri 210 XP (zafer + %30+ toprak).
- **Ödül hattı (ücretsiz, 30 kademe, her kademe 300 Sezon XP, tam hat 9.000 XP):** 22 kademe sezona özel kozmetik, yalnızca 8 kademe Jeton (toplam **21 Jeton**).
  - **4 bayrak** (kademe 4, 12, 20, 24; legendary tipi, yalnızca Sezon ödülü, Mağazada **satılmaz**, kartında `LİMİTLİ` etiketi var), **4 çerçeve** (8, 16, 18, 30), **7 amblem** (3, 7, 11, 14, 17, 22, 27), **7 unvan** (2, 6, 9, 13, 19, 23, 25), **Jeton** 1, 5, 10, 15, 21, 26, 28, 29. kademelerde (2-3 Jeton).
  - Toplanan kozmetik **kalıcıdır** (sezon bitince kaybolmaz). Sezon bayrakları diğer bayraklar gibi lobide ve haritada isim etiketinin üstünde görünür; kozmetikler (unvan / çerçeve / amblem) Mağaza'nın KİMLİK bölümünden kuşanılır.
- **Sezon bitişi:** hak edilmiş ama toplanmamış kademeler yeni sezonun ilk işleminde **otomatik toplanır** (kayıp yok); Sezon ekranında "Geçen sezonun N ödülü otomatik toplandı" notu çıkar. Yeni sezonda Sezon XP'si 0'dan başlar.
- **Premium hat:** altyapı hazır (hesapta `season.premium`, hat verisi, sunucuda `track:'premium'` talebi) ama **kapalı** (`SEASON_PREMIUM.enabled = false`): arayüzde hiçbir yerde görünmez, satın alma yolu yok, sunucu talebi `premium_disabled` ile reddeder, **hiçbir şey kilitlenmedi** (ücretsiz hat tam çalışır). İstemciye yalnızca `premiumEnabled:false` bayrağı gider.
- **Arayüz:** ana menüde **SEZON** düğmesi (toplanabilir ödül varsa `SEZON (n)` ve yeşil). Sezon ekranında üstte `SEZON 1: BÜYÜK FETİH`, `Bitmesine … • Türkiye saati`, `KADEME n / 30`, Sezon XP çubuğu ve `TÜMÜNÜ TOPLA (n)`; altında kaydırılan 30 kartlık ızgara (kartta ödülün görseli, adı, türü; durum: `ALINDI` / `TOPLA` / gereken XP). Maç sonu ilerleme satırında `Sezon XP +n`, günlük sınırda `Günlük Sezon XP sınırına ulaştın`, kademe atlayınca `Yeni sezon kademesi!` yazar.
- **Teknik:** sunucu mantığı `server/season.js` (yeni), veri `js/data/season.js` (yeni), ekran `js/scenes/SeasonScene.js` (yeni). Talep: mevcut `account:claim` olayı, `{ kind:'season', tier }` ya da `{ kind:'season', all:true }`. Hesapta: `acc.season = { n, xp, today, premium, prev }` ve kalıcı `acc.seasonClaims` (örn. `"1:5"`). Sezon kozmetikleri `seasonClaims`'ten TÜRETİLİR (ayrıca saklanmaz), bayraklar `ownedFlags`'e yazılır (eksikse kendini onarır).

**Yorumladığım yerler (yanlışsam söyle):**
- *"Yükseltme ve yeni bina neredeyse aynı"* → sayılara dokunmadım, yalnızca yorum / test / rehber metnini "bilinçli denge" olarak yeniden yazdım.
- *"Reklam XP x2'yi yeni hesaba dahil et"* → ödülü ya da x2 kuralını değiştirmedim; XP eğrisini x2 + görev XP'si dahil Mareşal 10 maçta ulaşılamaz olacak şekilde yeniden ayarladım (1,37).
- *"Premium'u şimdilik kitleme"* → altyapı var ama kapalı ve görünmez; hiçbir ödül ya da özellik kilitlenmedi ya da "premium'a özel" diye gösterilmedi.

**Elle test listesi**
- [ ] `bash setup.sh`, `npm run dev:all`. Giriş yap, menüde **SEZON** düğmesi görünsün (ranked / başla düğmeleriyle sığmalı, taşmamalı; telefonda yatay).
- [ ] SEZON'a gir: başlık `SEZON 1: BÜYÜK FETİH`, `Bitmesine … gün`, `KADEME 0 / 30`, `0 / 300 Sezon XP`, 30 kart; hiçbir yerde "premium" yazısı ya da kilit olmamalı.
- [ ] Sayılan bir maç oyna (en az 5 dk aktif): maç sonu satırında `Sezon XP +n`; Sezon ekranında XP artmalı. 4. kademe (1.200 XP) kartı `TOPLA` olmalı (Sezon XP'yi hızlandırmak için `accounts.json`'da `season.xp` değerini elle yükseltebilirsin); dokununca bayrak toplanır, bildirim çıkar, kart `ALINDI` olur, **Mağaza → BAYRAK → efsanevi sekmesi**nde sezon bayrağı sahip olunan ve kuşanılabilir görünür (satın alma düğmesi yok, `LİMİTLİ` etiketi var).
- [ ] `TÜMÜNÜ TOPLA (n)`: hak edilen tüm kademeler tek seferde gelsin; Jeton cüzdana eklensin; ikinci denemede (düğme pasiftir) ya da talep gelirse `Toplanacak sezon ödülü yok.`
- [ ] Günlük görev topla: Sezon XP +20 / +40 / +80 (günlük 600 sınırına girmez). Aynı gün 600'den fazla maç XP'si alınmaz ("günlük sınır" notu bugünkü sayıyı gösterir).
- [ ] Sezon kozmetikleri: **Mağaza → KİMLİK** (amblem / unvan / çerçeve sekmeleri) içinde `LİMİTLİ` etiketli sezon öğeleri; kazanılmamışlar kilitli, koşul metni `Sezon 1 (Büyük Fetih): Kademe n`; toplananlar kuşanılabilir.
- [ ] Ranked kalıcı kilit: `server/data/accounts.json` içinde hesabın `xp` değerini elle Seviye 10'un (1.297) altına indir, sunucuyu yeniden başlat: **RANKED hâlâ açık** olmalı (`hasUnlockedRanked: true`). Yeni hesapta ise RANKED 🔒 kilitli kalmalı.
- [ ] Sezon geçişi (saati oynatmadan test): hesabın Sezon 1'de en az 3 kademe hak etmiş ama toplamamış olsun (`season.xp` ≥ 900). Sunucuyu durdur, `js/data/season.js` içinde `epochMonth: '2026-12'` değerini geçici olarak `'2026-11'` yap (böylece Aralık = Sezon 2 olur), sunucuyu başlat, giriş yap: Sezon ekranı `SEZON 2` göstermeli, XP 0 olmalı, "Geçen sezonun 3 ödülü otomatik toplandı" notu çıkmalı, Jeton / kozmetikler hesapta olmalı. Sonra `epochMonth`'u `'2026-12'`'ye geri al. (Sezon 2'nin içeriği tanımsız olduğundan yedek Jeton hattı ve yer tutucu ad "Demir Çağ" görünür; bu beklenen. Kodla denendi: 900 XP, 3 kademe hak edilmiş → geçişte 3 kademe + 2 Jeton otomatik toplanır, `prev = {n:1, tiers:3, tokens:2}`.)
- [ ] Eski kayıt: Revizyon 24'ün `accounts.json`'ını koy; hesap açılsın, `season` alanı kendiliğinden oluşsun, hata çıkmasın.

**Bilinen sınırlar (dürüst liste)**
- **Yalnızca Sezon 1'in içeriği tanımlı.** Ocak 2027'de Sezon 2 başlar ama içeriği yoktur: oyuncular yedek hattı (yalnızca Jeton; her kademe 1, her 10. kademe 3 = 36 Jeton) görür; sezon adı listedeki yer tutucu addan gelir (Sezon 2 = "Demir Çağ", sonra "Kızıl Ufuk", "Fırtına Hattı"...). **Her ay yeni sezon verisi ve kozmetik eklemen gerekir** (`SEASON_DEFS` + `cosmetics.js` / `flags.js`); bunu iş akışına koymazsan Sezon 2'den itibaren oyun sönük kalır.
- **`epochMonth` yayın ayıyla eşleşmeli.** Şu an `2026-12`. Oyunu Aralık'ta çıkaramazsan oyuncular "Sezon 2" ya da daha ileri bir numarayla başlar (Sezon 1 kozmetikleri hiç dağıtılmaz). Yayın ayı farklıysa yalnızca `SEASON_RULES.epochMonth`'ı değiştir; test paketi bu değere göre takvim hesabını yeniden kontrol eder.
- **Sezon XP sayıları gerçek oyuncuyla DENENMEDİ.** Modelime göre (yalnız hesap, gerçek davranış değil): günde 2 maç + 1 kolay görev oynayan gündelik oyuncu ayda ~12. kademeye (128 XP/gün), günde 4 maç + 2 görev oynayan düzenli oyuncu ~25 günde 30. kademeye, günde 6+ maç oynayan sadık oyuncu ~14 günde, en hızlı olası (günlük 740 XP) 12,2 günde bitirir. Yani düzenli oyuncu için hat biraz kolay, gündelik oyuncu için yarısına bile varılmayabilir. Ayar: `SEASON_RULES.tierXp` (300; 360-400 yaparsan düzenli oyuncu ayı tam doldurur) ve `dailyMatchXpCap` (600).
- **Kademe başına sabit 300 XP:** son kademeler ilkine göre daha "ucuz" hissettirmez; artan eğri istersen `tierForXp` / `seasonProgress` değişir (test güncellemesi gerekir).
- **Premium hat uçtan uca denenmedi.** Sunucu ve veri tarafı birim testlerle (`premiumEnabled` yalnızca test için açılarak) denendi; arayüzü, satın alma akışı (IAP), fiyat ve premium ödül listesi YOK. Açacağın gün bunların hepsi yazılacak. Kapalıyken hesapta `premium:false` ve `premium_disabled` dışında bir yolu yok.
- **Sezon ekranı gerçek telefonda görülmedi.** Kart ızgarası, kaydırma ve düğme boyutları sahte Phaser'la ve ölçülerle denendi; küçük ekranda kart metni / yazı boyutu ilk kez senin testinde görülecek. Menüde düğme sayısı arttığı için küçük (örn. 360 px yükseklik) yatay ekranlarda düğmeler biraz küçülür.
- **Sunucu saatine bağımlı.** Gün / sezon sınırı sunucunun saatine göre (Türkiye saati, UTC+3 sabit; yaz saati yok). Render'da saat doğruysa sorun yok; saat kayarsa ay dönümü kayar. Sezon sonunda aynı anda çok oyuncunun otomatik toplaması yük yaratmaz (her hesap kendi girişinde işlenir) ama **gerçek ay dönümü canlıda hiç denenmedi** (yalnızca sahte saatle).
- **Ranked göç sezgisi:** eski hesapların "Ranked'i açtı mı" kararı `rankedMatches > 0` ya da `xp ≥ 680` sezgisine dayanır. 680-1.141 XP arası ama Ranked'i hiç denememiş eski hesaplar da açık sayılır (zararsız; kilit açılır). Geriye dönük kapatma yapılmaz.
- **Sezon bayrakları satılmaz.** Bayrak Mağazası'nda Sezon bayrağı yalnızca "Sezon 1 • Kademe n" olarak kilitli görünür; Jeton ile alınamaz. Kaçıran oyuncu sonradan edinemez (yeniden dağıtım / vitrin planı yok).
- **Yükseltme dengesi hâlâ AI'sız:** AI Komutanlar bina yükseltmez; "yayıl mı, güçlen mi" seçimini yalnızca insan oyuncular yapar. Bu, önceki bölümdeki sınırlardan değişmedi.
- **Sezon XP'sinde hile savunması basit:** sayılan maç kuralı (5 dk + aktiflik) ve günlük 600 sınırı dışında ek koruma yok; görev XP'si sınırsız ama günde 3 görevle sınırlı (en çok 140).

Testler: `t40` (yeni, sunucu, 155 doğrulama; bölümler: A takvim ve sezon numarası (Türkiye gece yarısı sınırı, ay uzunlukları, kalan süre), B hat verisi (30 kademe, 22 kozmetik / 8 Jeton / 21 Jeton, katalogla uyum), C hesap oluşturma ve cüzdan, D Sezon XP kaynakları ve günlük sınır, E ödül toplama (tek / hepsi / reddetme nedenleri), F premium kapalı, G sezon geçişi ve otomatik toplama, H kalıcılık (dosyaya yazıp yeniden yükleme), I Ranked kalıcı bayrağı ve eski hesap göçü, J XP eğrisi + reklam x2 değişmezi (gerçek hesap yollarıyla), K sunucu entegrasyonu: sahte soketlerle maç sonu Sezon XP'si, görev toplayınca Sezon XP, ağ üzerinden `account:claim` ile toplama, Ranked lobi kapısı), `t41` (yeni, istemci, 106 doğrulama: sezon cüzdan / profil işleme, `claimSeasonTier` / `claimSeasonAll`, Ranked kilidi kalıcılığı, menü SEZON düğmesi ve sayacı, SeasonScene başlık / ilerleme / kartlar / durumlar / kaydırma / TOPLA / TÜMÜNÜ TOPLA / bildirimler, premium metninin hiçbir yerde çıkmaması, maç sonu ilerleme satırı). `t4`, `t8`, `t9`, `t13`, `t25`, `t38` yeni XP eğrisi, sezon kozmetikleri, sezon bayrakları (Mağazada yalnızca kazanılır) ve "bilinçli denge" metnine göre güncellendi. Tüm istemci (19) ve sunucu (19) test paketi geçiyor, lint 0 hata (10 eski uyarı). Ayrıca yeni testlerin gerçekten bir şey yakaladığını görmek için ~20 hedefli bozma (mutasyon) denemesi yapıldı (ör. maç sonu ilerleme satırından Sezon XP'sini silmek, Mağazadaki "yalnızca kazanılır" engelini kaldırmak); hepsi bir teste takıldı.


## Revizyon 26 — Sosyal ve İstatistik Paketi (Maç Raporu, Profil, Liderlik)

Üç özellik de **sunucu otoriteli**: sayıları sunucu üretir, istemci yalnızca gösterir (istemci hiçbir sayıyı bildiremez). Ortak sabitler / yardımcılar: `js/data/social.js`.

**1) Maç Raporu + "Maçın MVP'leri"**

Tanımlar (sunucuda sayılır; insan ve AI Komutanların HEPSİ için):

| Sütun | Anlamı |
|---|---|
| **Karo** | Maç boyunca ele geçirilen karo sayısı (boş araziye genişleme + düşmandan fetih). Bomba kraterleri sayılmaz; aynı karoyu tekrar almak tekrar sayılır. |
| **Bomba** | Sunucunun kabul edip **fırlattığı** bomba sayısı (SAM'a takılan ya da boşa giden de sayılır). Türüne göre ayrıca tutulur. |
| **Eleme** | Son karosunu SENİN fethinle ya da bombanla kaybederek elenen rakip sayısı (AI dahil). Kendi kendine / kabile ile elenme kimseye yazılmaz. |
| **Puan** | Maçın XP formülünün temel değeri (katılım + süre + toprak + zafer). Destekçi / reklam x2 **hariç**. 60 sn'den kısa maçta herkes için 0. AI satırlarındaki puan "aynı formülle olurdu" değeridir (hesaba yazılmaz). |

- **Akış:** maç bitince sunucu tüm komutanları sıralar, her oyuncuya kendi özetini gönderir (`match:end` içindeki `report`): ilk 8 satır + **kendi satırın** + üç yıldız. Sıralama: kazanan 1.; sonra hayattakiler (toprağa göre); sonra elenenler (geç elenen önde); eşitlikte düşük sahip numarası.
- **Maçın yıldızları:** "EN ÇOK KARO FETHEDEN", "EN ÇOK BOMBA ATAN", "EN ÇOK DÜŞMAN ÖLDÜREN". Eşitlikte tabloda daha üstte olan alır; değeri 0 olan kategoride kimse yıldız olamaz ("Kimse yok"). Yıldız AI olabilir (kartta "(AI)").
- **Maç sonu ekranı:** alt satır üç düğme: **YENİDEN OYNA | MAÇ RAPORU | ANA MENÜ** (rapor yoksa eski iki düğme: ANA MENÜYE DÖN). Panelde `Sen: 500 Karo, 3 Bomba, 12 Eleme` satırı (ekrana sığarsa; küçük ekranda yalnızca Maç Raporu panelinin altında görünür).
- **MAÇ RAPORU paneli:** üstte 3 yıldız kartı (kendi kartların kehribar + "SEN"), tablo (# · KOMUTAN · KARO · BOMBA · ELEME · PUAN), kendi satırın **kehribar vurgulu**; ilk 8'de değilsen 9. satırda ayraçla sabitlenir. Altta `Sen: ... • N Puan`. KAPAT ya da yeni lobi / maça geçiş paneli kapatır.
- **Kariyere işleme:** maç, XP ödülüyle AYNI koşulda sayılır (en az 60 sn, oyuncu devralınmamış, terk edilmemiş). Elenip bilerek ayrılan oyuncu çıkarken sayılır (o ana kadarki sayaçlarla, MVP yok), maç sonunda ikinci kez sayılmaz.

**2) Oyuncu Profili (`ProfileScene`)** — Ana menüde **profil kartına** dokun (kartın sağ üstünde `PROFİL >` ipucu). Ad değiştirmek için ad alanına dokunmak hâlâ çalışır.
- Kimlik: bayrak, ad, rütbe + seviye, XP çubuğu, **toplam Jeton**, lig + LP çubuğu + en yüksek LP (Ranked kilitliyse "RANKED KİLİTLİ").
- Kariyer: **Toplam Maç, Galibiyet Oranı** (`%37,5`; maç yoksa `-`), **Fethedilen Karo, Atılan Bomba, En Çok Kullanılan Bomba** (tür adı + kaç kez; eşitlikte Napalm → Kimyasal → Nükleer → Hidrojen sırası), Elenen Rakip, Maçın MVP'si (kaç kategori birinciliği), Ranked zafer / maç.
- Kozmetikler: Bayrak ve her kozmetik türü için `sahip / toplam`; toplam sayı; şu an kuşanılanlar.
- Veri: sunucudaki hesaptan (`accounts.json` → `career`, `matches`, `wins`, `xp`, `tokens`); sahne açılınca hesap yenilenir ve sunucudan yeni değer gelince canlı güncellenir. Kaydırma: parmakla sürükle.

**3) Global Liderlik (`LeaderboardScene`)** — Ana menüde **LİDERLİK** düğmesi (SEZON'un yanında).
- İki sekme: **LİG PUANI** (Ranked LP; yalnızca Ranked maç oynamış / LP'si olan hesaplar) ve **SEVİYE / XP** (XP'si olan her hesap). Her biri **En İyi 100**.
- Eşitlik (sıra her zaman kesin): LP → en yüksek LP → Ranked zaferi → en eski hesap → hesap no; XP → zafer sayısı → en eski hesap → hesap no.
- Görünüm: mat plakalar, kehribar vurgu; **1. altın, 2. gümüş, 3. bronz** (mat metal tonları, parlama yok). Listedeysen satırın kehribar. **Kendi sıran listenin en altında sabit şeritte** (kaydırmayla kaybolmaz): `#150 · ad · lig · değer` ve "163 oyuncu arasında"; listede değilsen nedeni yazar ("listeye girmek için bir Ranked maç oyna").
- Sunucu tüm hesapları tarar, **30 sn önbellekler** (istek başına tarama yok). Hesap başına dakikada en çok 20 istek. Gizlilik: yalnızca ad, XP / LP, rütbe, bayrak gider; **hesap kimliği ve gizli anahtar asla gönderilmez**.
- Ad: oyuncunun en son lobiye girişte kullandığı (sunucunun temizlediği) ad. Hiç adı kaydedilmemiş eski hesaplar "Komutan A1B2" olarak görünür.

**Yorumladığım yerler (yanlışsam söyle):**
- *"Kazanılan puan"* → maçın XP formülünün temel değeri (Destekçi / reklam bonusu hariç). Sezon XP'si değil, LP değil.
- *"Eleme"* → rakibin SON karosunu senin fethin ya da bombanla alması. AI da eleme sayılır, AI'yı eleyen de.
- *"Galibiyet oranı"* → hesabın sayılan tüm maçlarındaki (normal + Ranked) zafer / maç.
- *"En Çok Kullanılan Bomba Türü"* → fırlatılan bomba sayısına göre (isabet değil).
- *"Seviye / XP" liderliği* → toplam XP (seviye ve rütbe ondan türer). *"Yüksek Ranked LP"* → mevcut LP (en yüksek LP yalnızca eşitlik bozucu).
- *"HUD üzerinde tablo"* → maç sonu ekranından açılan panel olarak yaptım (tabloya yer açmak için ana bitiş paneli kalabalık olmasın diye ayrı panel).

**Elle test listesi**
- [ ] Sayılan bir maç oyna (en az 1 dk; Ranked ve normal). Bitişte üç düğme görünsün; `MAÇ RAPORU` tabloyu açsın: 3 yıldız kartı, 8 satır, kendi satırın kehribar, altta `Sen: ... • N Puan`. Düğmeler / yazılar taşmasın (640x360 ve telefonun gerçek boyutunda).
- [ ] Ranked'de bomba at, birini ele: rapordaki Bomba / Eleme sayın ve yıldız kartların doğru; kartta "SEN" etiketi görünür.
- [ ] Elen ve **İZLE**de maçın bitmesini bekle: bitişte rapor yine açılır (satırın "elendi" sırasındadır). Elenip ÇIK dersen rapor gelmez ama kariyerine yazılır.
- [ ] Çok kısa maç (60 sn'den önce bitir): rapor görünür, Puan 0, profilde Toplam Maç artmaz.
- [ ] Ana menü: profil kartına dokun → PROFİL açılır; değerler az önceki maçla uyumlu (Toplam Maç +1, karo / bomba artmış, galibiyet oranı doğru). Geri → menü. Ad alanına dokun → ad değişir (profil açılmaz).
- [ ] Sunucuyu kapat / aç: profildeki kariyer değerleri aynı kalır (`server/data/accounts.json` → hesabın `career` alanı).
- [ ] LİDERLİK: iki sekme arasında geçiş; yükleniyor yazısı; kendi satırın altta sabit; kaydırırken alt şerit yerinde. İnternet yokken "Sıralama alınamadı" yazısı çıkar (çökme yok).
- [ ] **Çok oyunculu görünüm için sahte hesap ekle** (SUNUCU KAPALIYKEN; sunucu dosyayı bellekten geri yazar): `server/data/accounts.json` yanında şu komutu çalıştır, sonra sunucuyu aç:
      `node -e 'const fs=require("fs");const f="server/data/accounts.json";const d=JSON.parse(fs.readFileSync(f,"utf8"));for(let i=1;i<=120;i++)d.accounts.push({id:"fake"+i,secret:"x",createdAt:Date.now()-i*1000,displayName:"Test Komutan "+i,xp:i*40,lp:i*15,peakLp:i*15,rankedMatches:3,rankedWins:1,matches:10,wins:i%7});fs.writeFileSync(f,JSON.stringify(d))'`
      Madalyalar (ilk 3), 100 satır, sıran 100'ün dışındaysa sabit şeritte `#NN` görünür. **Silmek için** (yine sunucu kapalıyken): aynı komutta `for ...` yerine `d.accounts=d.accounts.filter(a=>!String(a.id).startsWith("fake"));` kullan.
- [ ] Ranked'e hiç girmemiş hesapta LİG PUANI sekmesinde sabit şerit `-` ve "bir Ranked maç oyna" der; SEVİYE / XP sekmesinde sıran görünür.

**Bilinen sınırlar (dürüst liste)**
- **Adlar denetlenmiyor.** Liderlik herkese açık bir liste: küfürlü / taklit bir ad olduğu gibi görünür (yalnızca uzunluk kesilir). Yayından önce bir küfür filtresi ve şikâyet / gizleme yolu şart. Oyuncunun listeden çıkma (gizlenme) seçeneği de yok (KVKK / GDPR açısından yayın öncesi düşünülmeli).
- **Ad, yalnızca lobiye girişte kaydedilir.** Liderlik tablosuna eklenmek isteyen eski hesap, bir sonraki lobi girişine kadar "Komutan XXXX" adıyla görünür. Adlar benzersiz değildir (iki "Komutan" olabilir).
- **Eski hesabın kariyeri bir alt sınırdır.** Karo / bomba toplamları görev sayaçlarından bir kez tohumlanır (bunlar yalnızca sayılan maçları ve İSABET eden bombaları içerir); bomba türü geçmişi ve eleme geçmişi yoktur, "En Çok Kullanılan Bomba" ilk bombandan sonra dolar. Yeni hesaplar tam sayılır.
- **Bomba iki yerde farklı sayılır:** Profil / rapor "atılan" bombayı (SAM'a takılan dahil), görevler / başarımlar "isabet eden" bombayı sayar.
- **MVP, bilerek ayrılan elenmiş oyuncuya yazılmaz** (çıkış anında maç henüz bitmemiştir; yıldızlar bitişte belli olur). Ayrıca ona rapor da gönderilmez.
- **Eleme kredisi yalnızca son karoyu fetihle / bombayla alandır.** Rakip maçı terk edip AI devralırsa ya da maç bitince hayatta kalırsa eleme yazılmaz; kabilenin ya da kendi kendine elenme de kimseye yazılmaz.
- **AI satırlarındaki Puan varsayımsaldır** (aynı formül, hesaba yazılmaz). Rapor yalnızca bitiş anındaki görüntüdür: maç geçmişi / eski raporlar saklanmaz.
- **Önbellek 30 sn eskiyebilir.** Maçtan hemen sonra liderliğe girersen sıran bir sonraki yenilemede güncellenir (kendi XP / LP değerin canlı, sıra numaran önbellekten gelir).
- **Liderlik tüm zamanların listesidir:** sezona bağlı değil, sıfırlanmaz; uzun süredir oynamayan hesaplar da listede kalır (hareketsizlik düşüşü yok).
- **Ölçek:** her yenilemede tüm hesaplar taranıp sıralanır (30 sn'de bir). Testte 20.000 hesabın iki listesi bu ortamda ~20 ms'de kuruldu (üst sınır testi 1,5 sn); asıl sınır tarama değil, hesapların tek JSON dosyasında durması: on binlerce aktif hesaptan sonra gerçek veritabanı (ve sıralı küme / indeks) gerekir.
- **Başka oyuncunun profili görülemez** (listedeki satıra dokunmak bir şey açmaz); arkadaş listesi yok.
- **Yerleşim gerçek telefonda görülmedi.** Rapor paneli, Profil ve Liderlik sahte Phaser'da ve ölçülerle (640x360, 568x320, 800x400, 1280x720) denendi. Maç sonu paneli ZATEN dar ekranda kalabalıktı: 640x360'ta "Ranked + bonus + görev + XP x2 düğmesi" birlikte olunca panel 374 px olur ve ekranı ~14 px aşar (Revizyon 25'ten beri; bu turda yalnızca "Sen: ..." satırı sığmadığında kendini gizler). İlk gerçek cihaz testinde bu en kötü durum elle bakılmalı.
- **Liderlik isteği bir kez yapılır:** hata olursa "tekrar dene" düğmesi yok; sekmeler arasında geçmek ya da sahneden çıkıp girmek yeniden ister.

Testler: `t42` (yeni, sunucu, 173 doğrulama; bölümler: A ortak veri ve yardımcılar (satır / oran / madalya biçimleri), B `ReportLedger` (karo / bomba türü / eleme / elenme anı, bozuk olay ve yedek verisi), C `buildMatchReport` + `reportFor` (sıralama, MVP eşitliği, ilk 8 + kendi satırım, gizli alan sızıntısı yok), D kariyer (eski hesap tohumu, bozuk dosya, toplama, en iyiler, ad kaydı), E liderlik (150 hesapta İlk 100, eşitlikler, uygunluk, önbellek, saat geri gitmesi, gizlilik, 20.000 hesap hız), F gerçek maç: gerçek saldırı / bomba / eleme olayları rapora dönüşür, AI sayılır, istemci sayaç gönderemez, oda yedeği (yakalama + gerçek geri yükleme, eski yedekte rapor yok), MATCH_END raporu, kariyer ve `wallet.career`, `leaderboard:get` + hız sınırı, yeniden başlatmada kalıcılık, G elenip ayrılan oyuncu tek sefer sayılır ve çok kısa maç hiçbir şey saymaz), `t42` (yeni, istemci, 94 doğrulama: ClientWorld kariyer / liderlik isteği / rapor, HUD üç düğme + "Sen: ..." satırı, rapor paneli (yıldızlar, vurgu, sabit satır, 4 ekran boyutu), bozuk rapor, temizlik), `t43` (yeni, istemci, 128 doğrulama: Profil (değerler, kaydırma, boş hesap), Liderlik (yükleniyor / hata / boş, madalyalar, sabit şerit, sekmeler, geç gelen cevap, 4 ekran boyutu), menü girişleri (profil kartı, LİDERLİK, ad alanı çakışması)). Mevcut paketlerden yalnızca `t41` değişti (menüde SEZON + LİDERLİK artık yan yana); `t24` (emoji yasağı) ve `t31` (yuvarlak köşe / gölge / neon yasağı) tüm `js/` dosyalarını taradığı için yeni sahneleri ve paneli de denetler (`t24` ilk koşuda Profil'deki bir `→` karakterini yakaladı, düzeltildi). Tüm istemci (21) ve sunucu (20) test paketi geçiyor, lint 0 hata (10 eski uyarı). Yeni testlerin gerçekten bir şey yakaladığını görmek için ~65 hedefli bozma (mutasyon) denemesi yapıldı (ör. eleme kredisini kendi kendine elenmeye de vermek, liderlikte eşitlik zincirinden en eski hesap kuralını silmek, sabit "sen" şeridini kaydırmaya açmak, geç gelen liderlik cevabını yok saymamak); ilk turda 4 bozma teste takılmadı (liderlikte "en eski hesap" eşitlik kuralı, liderlikte bayrak etiketi, maç sonu panelinde "Sen:" satırının ekrana sığma denetimi, oda yedeğinden rapor geri yükleme); her biri için test eklendi / sıkılaştırıldı ve artık yakalanıyor.

## Revizyon 27 — Sınırsız Bina Yığma + Filtrelenmiş Askeri İşaret (Emote) Sistemi

İki bağımsız sistem. Kapsam bilerek yalnızca bunlardır (ekteki öğretici, envanter, ekonomi, "Üssüme Dön", LOD ve denetim maddeleri YAPILMADI; en alttaki "Kapsam dışı" bölümüne bak).

### SİSTEM 1 — Bina sistemi: seviye YOK, sınırsız aynı bina

**Ne değişti**
- Bina seviyesi / yükseltme **tamamen kaldırıldı** (kod, ağ olayı, arayüz, hesap alanı yok). Elindeki bir binanın üstüne yükseltme düğmesi çıkmaz.
- Aynı türden **istediğin kadar bina** kurabilirsin; üst sınır yok. Tek doğal sınır **fiyat merdiveni** ve cüzdan tavanı. (**Revizyon 28'de yumuşatıldı**: ilk 8 bina üstel, sonrası doğrusal; adımlar Karakol %12, Fabrika %25, Şehir %18, SAM %20, Liman %25, Silo %30. Güncel tablo en alttaki Revizyon 28 bölümünde.)
- **İç içe / üst üste inşa:** sahibin AYNI türden bir binasıyla (tamamen ya da kısmen) çakışan yeni bina o **yığına eklenir**. Haritada tek bina + rozet (`ŞEHİR x3`) görünür. Farklı türle çakışmak hâlâ "dolu" hatasıdır. Yeni bina yine kendi karolarının tamamı senin karanda olmalıdır. Sürükle-bırak ile aynı türün üstüne bırakmak da yığına ekler.
- **Yığın etkisi (sayıyla çarpılır):** Şehir +25K asker kapasitesi, Fabrika +15K altın/dk, Liman +20K altın/dk, SAM her biri ayrı füze yakalama denemesi (en çok 2). Karakol ve Silo yığında etkiyi artırmaz (yalnızca fiyatı tırmandırır).
- **Yığın riski:** **Dört bomba da (Napalm, Kimyasal, Nükleer, Hidrojen) isabet ettiği yığının TÜM binalarını tek vuruşta yıkar; istisna yok** (Revizyon 28; Rev27'de Kimyasal bina yıkmıyordu, artık yıkıyor). Ayrıca düşman yığının TEK bir karosunu bile fethederse yığının tamamı yıkılır (çok karolu bina bölünemez; bu kural eskiden de vardı, yığınla birlikte riski büyüdü). Fiyat sayacı yıkılan bina sayısı kadar düşer.
- **Kendi bina kartı:** kendi binana dokununca kart yalnızca **ad + şu anki getiri + YIK** gösterir (örn. `Şehir x3`, `+75K Asker Kapasitesi`). Seviye, yükseltme, bir sonraki seviye metni yok. **YIK** yığından BİR bina kaldırır (iade YOK; sunucu sahipliği doğrular; yığın 1 ise bina tamamen kalkar ve fiyat geri iner).
- Oda yedeği yığınları korur (eski yedek / eski maç yığınsız tek bina olarak açılır).

**Elle test listesi (Codespaces, telefon)**
- [ ] Maç başlat, altın biriktir. Şehir kur; sonra AYNI Şehrin üstüne / yarısına bir Şehir daha kur: haritada tek bina + `ŞEHİR x2` rozeti, asker kapasitesi +25K daha artar.
- [ ] Aynı türü art arda kur: her seferinde fiyat üstel artıyor (örn. Fabrika 1. = taban, 2. = x1,4 ...). Altın yetmeyince "yetersiz altın" uyarısı çıkıyor; sınırsız ama pahalı.
- [ ] Farklı türün üstüne kurmayı dene (Fabrika'nın üstüne Şehir): "alan dolu" uyarısı.
- [ ] Binayı sürükleyip aynı türün üstüne bırak: yığına eklenir.
- [ ] Kendi yığınına dokun: kart yalnızca ad + getiri + YIK. YIK'a bas: sayı bir azalır, fiyat bir basamak geri iner, altın iadesi YOK.
- [ ] Yığına Hidrojen / Nükleer / Napalm / Kimyasal at (Silo gerekir): yığının TAMAMI gider, rozet kaybolur. Kimyasal toprağı sahipsiz bırakmaz (yalnızca bina + asker alır), tek bir binayı da yıkar.
- [ ] Bir rakibe ya da AI'ya yığınının kenarındaki TEK karoyu fethettir: yığının tamamı yıkılır (rozet kaybolur, fiyat geri iner).
- [ ] 640x360'ta rozet ve kart taşmıyor, haritayı uzaklaştırınca rozetler okunur kalıyor.

**Bilinen sınırlar (dürüst liste)**
- **Fiyat merdiveni tek dengeleyici.** Fabrika / Liman yığınında getiri doğrusal, fiyat üstel olduğu için kâr ancak ilk birkaç binada anlamlıdır; ama tavan olmadığı için çok altınlı oyuncu / uzun maçta bina sayısı çok büyüyebilir (kapasite ve gelir sayıyla orantılı). Gerçek maçta denge testi yapılmadı.
- **Kısmi çakışmada yığın seçimi belirlidir ama sezgisel olmayabilir:** birden çok yığına çakışan bırakmada tıklanan karodaki yığın, yoksa en küçük kök karolu olan seçilir.
- **Rozet** çok büyük sayılarda (`x1000`) dar yer kaplayabilir; gerçek cihazda görülmedi.
- **Yığın tek noktadan kırılgandır:** tek bomba (Napalm dahil) ya da tek karo fethi bütün yığını yok eder. İstediğin risk bu (Hidrojen / Nükleer); Napalm'ın da dahil olması ve fetih kuralı mevcut "bina yıkan bomba" ve "çok karolu bina bölünemez" kurallarından geliyor, ayrıca ayarlamadım. Yığın için uyarı penceresi yok.
- **Eski oda yedeği (Rev24-26) yanlış yorumlanır:** yedekteki bina değeri aynı bit düzenini kullandığı için seviye N olan eski bir bina yeni sunucuda **N'li yığın** olarak açılır (örn. seviye 3 Şehir → x3 yığın, 3 Şehir etkisi). Yalnızca sunucuyu Rev27'ye geçirirken sürmekte olan maçlar için geçerlidir; geçişi maç yokken yap ya da `server/data/rooms.json` dosyasını sil. Kalıcı bir göç yazılmadı.

### SİSTEM 2 — Askeri İşaret (Emote) sistemi, sunucu süzgeçli

**Kurallar (hepsi SUNUCUDA zorlanır)**
- **Kim görür:** işareti gönderen + (a) toprağı gönderenin toprağıyla **4 yönlü sınır komşusu** olan oyuncular + (b) kamerası gönderenin en az bir karosunu gören oyuncular (kamera kutusu 2 karo payla genişletilir). Kamerası bildirilmemiş ve komşu olmayan oyuncu HİÇ almaz. Diğer oyunculara paket bile gitmez (`server/eventFilter.js` → `emoteRecipients`).
- **Bekleme:** oyuncu başına **10 sn** (sunucu oyun saatiyle). Reddedilen istek beklemeyi uzatmaz, kimseye yayılmaz. İstemci düğmesi aynı süreyi iyimser sayar, sunucu cevabıyla (`leftMs`) uyumlanır.
- **Gösterim:** işaret ikonu gönderenin ad / bölge plakasının üstünde **3 sn** durur, son 0,7 sn yumuşakça soluyup kaybolur (kısa bir "belirme" animasyonu var). Yenisi gelirse eskinin yerini alır.
- **Elenen / izleyici işaret gönderemez.** İşaret AFK korumasını SIFIRLAMAZ (eylem sayılmaz); AI komutanlar işaret göndermez.
- **Kamera raporu:** istemci `view:report` ile kamera kutusunu en çok saniyede 1 gönderir (sunucu sınırı: dakikada 90); sunucu kutuyu doğrular ve haritaya kırpar.

**Ücretsiz işaretler (4):** Kılıç (Saldırı), Kalkan (Savunma), Bayrak (Fetih), Yürüyüş (Genişleme).

**Mağazada yeni sekme `İŞARET`** (SETLER'in solunda; Revizyon 28'de dar ekrana sığsın diye `İŞARETLER` -> `İŞARET`), Jeton ile satılır, hesaba kalıcı yazılır (`accounts.json` → `ownedEmotes`):

| İşaret | Nadirlik | Fiyat |
|---|---|---|
| Barut Fıçısı | Sıradan | 60 Jeton |
| Kuru Kafa | Nadir | 120 Jeton |
| Radyasyon | Nadir | 120 Jeton |
| Ateşli Kılıç | Destansı | 900 Jeton |
| Kartal | Destansı | 900 Jeton |

Satın alma onay penceresiyle yapılır; yetersiz Jetonda "JETONUN YETMİYOR" akışı açılır; sahip olunan kartta `SAHİPSİN`. Sunucu fiyatı ve sahipliği doğrular (istemci fiyat gönderemez).

**Maç içi arayüz:** alt şeritte `BOMBA AT`'ın yanında **İŞARET** düğmesi (44x44). Dokununca 5x2'lik seçici açılır: sahip olduklarına dokununca gönderilir; kilitli olana dokununca mağaza ipucu çıkar (ad + fiyat). Bekleme sırasında düğme geri sayım (`10 sn`) gösterir ve ikon sönükleşir. Bomba menüsü / bina menüsü / AYRIL penceresi açılınca seçici kapanır (aynı anda tek panel).

**Elle test listesi (Codespaces, telefon; en az 2 gerçek cihaz / sekme gerekir)**
- [ ] 2 oyuncuyla maç başlat. A: İŞARET → Kılıç. A'nın isminin üstünde 3 sn ikon (belirir, sonda solar). B'nin kamerası A'nın toprağındaysa B de görür; B A'dan uzağa bakıyorsa (ve sınır komşusu değilse) GÖRMEZ.
- [ ] B kamerasını A'ya çevir, A işaret gönder: B ~1 sn içinde alır (kamera raporu gecikmesi). B tekrar uzağa bakınca bir sonraki işareti almaz.
- [ ] İki oyuncunun toprağı birbirine değiyorsa kamera nereye bakarsa baksın karşı taraf işareti alır.
- [ ] A hemen ikinci işareti göndermeye çalışsın: düğme `10 sn` geri sayımdadır; geçince tekrar `İŞARET`. Aralarında seçici açılırsa alt satırda `Bekleme: N sn` yazar.
- [ ] Mağaza → İŞARETLER sekmesi: 4 ücretsiz + 5 satılık kart; Jeton yetersizken Kartal'a bas: "JETONUN YETMİYOR". Yeterliyken Kuru Kafa'yı al: onay → `SAHİPSİN`, Jeton düşer; maçta seçicide kilit kalkar; uygulamayı kapatıp aç: hâlâ sahip.
- [ ] Elen, İZLE'ye geç: İŞARET düğmesi görünmez.
- [ ] 640x360'ta İŞARET düğmesi yüzde düğmeleri ve BOMBA AT ile üst üste binmiyor; seçici üst çubuk ile alt şerit arasına sığıyor.
- [ ] Çok sıkı döngü: aynı oyuncudan saniyede çok işaret isteği sunucuda bekleme + eylem sınırı ile elenir; bağlantı kopmaz.

**Bilinen sınırlar (dürüst liste)**
- **Gerçek cihazda / gerçek ağda görülmedi.** İşaret çizimi (3 sn / soluma / belirme), düğme yerleşimi ve seçici sahte Phaser'da ve ölçülerle (640x360, 800x400, 1280x720) denendi; sahne içi görünüm ve akıcılık ilk gerçek cihaz testinde bakılmalı.
- **Kamera raporu ~1 sn gecikmeli:** hızlı kaydırırken işaret sınırda bir saniye eksik / fazla görünebilir (2 karo pay ile yumuşatıldı). Kamera hiç bildirilmemişse (ör. çok eski istemci) yalnızca sınır komşuluğu geçerlidir.
- **Her işaret isteğinde haritanın tamamı taranır** (240x95 = 22.800 karo; gönderen başına en çok 10 sn'de bir): bu ölçekte ucuz; harita büyürse alan indeksi gerekir.
- **Bekleme oyun saatindedir, kayda geçmez:** oda yedeğinden geri yüklenen maçta bekleme sıfırlanır (bir işaret en fazla fazladan bir kez gidebilir). Sunucu yeniden başlarsa ücretsiz kullanım yine 10 sn ile sınırlıdır.
- **İçerik denetimi yok:** işaretler sabit katalogdur (serbest metin yok), ama küfür / taciz anlamı olan sembol yok diye kontrol edilmedi (Kuru Kafa, Radyasyon gibi ikonlar kültürel olarak yanlış anlaşılabilir; yayın öncesi gözden geçir).
- **Susturma / engelleme yok:** bir oyuncu karşısındakinin işaretlerini kapatamaz. Spam 10 sn beklemeyle sınırlıdır ama kapatma ayarı yoktur.
- **Satın alınan işaret iade edilemez / hesaplar arası taşınmaz;** satın alma yalnızca Jeton ile (para ile doğrudan satış yok), IAP ürünü eklenmedi.
- **Ses yok:** işaret gelince ses çalmaz (yalnızca görsel).

### Testler
- `t44` (yeni; sunucu 171, istemci 70 doğrulama): ortak sözleşme (seviye yok, fiyat merdiveni aynen), harita yığma kuralları, kapasite / gelir / savunma, bomba (Hidrojen / Nükleer / Napalm / Kimyasal) ile tüm yığının yıkılması (Rev28: Kimyasal tek binayı da yıkar), fetih olayı, delta, oda yedeği, gerçek maçta `action:build` / `action:demolish`; istemcide kart (ad + getiri + YIK), rozet, sürükle-bırak.
- `t45` (yeni; sunucu 114, istemci 170 doğrulama): `emoteRecipients` (sınır 4 yön, kamera payı, elenmiş gönderen, kamerasız oyuncu), `EmoteHub` (bekleme, kamera kaydı, reddedilen istek), gerçek maçta `action:emote` / `view:report` / `account:buyEmote` (sahiplik, fiyat, bakiye, hız sınırı, başka oyuncuya sızma yok, AFK koruması), istemci düğmesi / seçici / geri sayım / mağaza sekmesi (satın alma akışı, 4 ekran boyutu) ve tasarım kuralları (emoji yok, yuvarlak köşe / gölge / parlama yok).
- Değişen mevcut paket: `t9` (mağaza 7 → 8 sekme grubu). `t24` / `t31` tüm `js/` dosyalarını taradığı için yeni dosyaları da denetler.
- Tüm istemci (22) ve sunucu (21) paketi geçiyor; lint 0 hata (10 eski uyarı). Yaklaşık 75 hedefli bozma (mutasyon) denemesi (sunucu 33, istemci 42): hepsi teste takılıyor (bir tanesi davranışı değiştirmeyen eşdeğer bir optimizasyondu). Mutasyon turunda 3 bozma ilk başta testlerden kaçtı (işaret kartı düğme durumu, mağaza sütun sayısı, işaret açılınca bomba menüsünün kapanması); testler sıkılaştırıldı, hepsi yakalanıyor. Ayrıca sunucu `t45`'te haritaya bağlı seyrek (yaklaşık 5'te 1) bir test hatası bulundu ve düzeltildi (oyun kodu değil, sınır komşusu aranırken yalnızca sağ yönü denenmesi); düzeltmeden sonra ardışık 39 çalıştırma temiz.

### Kapsam dışı (bu tur için; HEPSİ Revizyon 28'de yapıldı)
Öğretici (tutorial), envanter, ekonomi değişiklikleri, "Üssüme Dön" düğmesi, LOD (uzak zoom sadeleştirme) ve tam denetim Revizyon 27'de bilerek yapılmadı; aşağıdaki Revizyon 28 bölümünde eksiksiz teslim edildi.


## Revizyon 28 — İlk Maç Eğitimi, Envanter, Ekonomi, Üssüme Dön, Zoom LOD, Bomba eşitleme + TAM DENETİM

Revizyon 27'de ertelenen 5 madde + bomba revizyonu + tam denetim (Mağaza, Envanter, Jeton, Kuşanma, sunucu, metin taşması). Bu tur "yarım iş" bırakmaz; aşağıda her madde, nasıl denenir ve dürüst sınırlar var.

### 1) İlk Maç Eğitimi (öğretici)
- Hesabın `hasCompletedTutorial` bayrağı var (eski hesaplar için `false` açılır, elle göç yok). İlk "OYUNA BAŞLA"da oyuncu **özel, yalnızca botlu güvenli bir odaya** (1 insan + 3 AI Komutan, 3 sn geri sayım, en çok 8 dk) alınır; gerçek oyunculara karışmaz.
- 4 balon, sırayla ve **sunucunun doğruladığı** adımlar: **Genişle** (boş toprağa saldır) -> **Fabrika kur** -> **Şehir kur** -> **Saldır** (bir rakibe). Başlangıç altını Fabrika + Şehir'e yetecek kadar artırılır (`TUTORIAL.bonusGold`). AI bu odada güvenli moddadır (oyuncuya saldırmaz).
- **Eğitim HİÇBİR ödül (Jeton vb.) vermez;** yalnızca mekanikleri öğretir. 4 adım bitince sunucu yalnızca hesap bayrağını kapatır (`AccountStore.completeTutorial`, ikinci çağrı yine hiçbir şey yapmaz). Son balon metni: "Eğitim bitti! Bundan sonrası sende, komutan!". **ATLA** düğmesi vardır (`tutorial:skip`, hesap başına dakikada 6). Yarıda bırakan en çok **2 kez** zorlanır, sonra bayrak `false` kalsa da bir daha dayatılmaz.
- Eğitim maçı kariyere / günlük Jeton ödülüne / sıralamaya yazılmaz, oda yedeğine alınmaz.
- Kapatma anahtarı: sunucuda `VANTAGE_TUTORIAL=0` (testler için).

**Elle test (Codespaces, telefon)**
- [ ] Yeni hesapla (tarayıcı verisini sil) OYUNA BAŞLA: normal lobi yerine kısa geri sayım + botlu oda, 1. balon "Genişle".
- [ ] Sırayla boş toprağa saldır, Fabrika kur, Şehir kur, bir rakibe saldır: her adım balonu ilerletir; 4. adımdan sonra "Eğitim bitti!" balonu çıkar; Jeton bildirimi YOK ve bakiye DEĞİŞMEZ.
- [ ] Menüye dön, tekrar OYUNA BAŞLA: artık normal lobi. Jeton tekrar artmaz.
- [ ] Yeni hesapla eğitimde ATLA: sonraki başlangıç normal lobi (ATLA da ödül vermez).
- [ ] Yeni hesap aç, eğitimi bitir, menüde Jeton bakiyesine bak: açılıştaki bakiyeyle aynı olmalı.

### 2) ENVANTER sekmesi (`InventoryScene.js`)
- Ana menüde **MAĞAZA** yanında **ENVANTER** düğmesi. 14 kategori (bayrak, amblem, çerçeve, sınır, iz, desen, unvan, bomba, bina, zafer, elenme, kart, harita teması, işaret) iki satır çip.
- Varsayılan: sahip olunanlar önde, kuşanılı olan en başta (`KUŞANILDI` etiketi). **"SADECE SAHİP OLDUKLARIM"** filtresi: açıkken kilitli ürünler gizlenir, kapalıyken sonda soluk görünür (nasıl kazanılır / fiyat satırıyla).
- Her kartta doğrudan **KUŞAN** / **ÇIKAR** düğmesi (sunucu `account:equip*`, sahiplik sunucuda doğrulanır). İşaretler için kartta `HAZIR` (maçta seçiciden kullanılır). Karta (düğme dışına) dokunmak bilgi bildirimi verir; kilitliyse "Mağaza > ..." yönlendirir. Hiç ürün yoksa "MAĞAZAYA GİT".
- Liste sanallaştırılmıştır (226 bayrak için ~20 kart nesnesi), atalet kaydırma var.

**Elle test**
- [ ] Menü -> ENVANTER: sayaç "KATEGORİ: n / N sahipsin". Bir bayrağa KUŞAN: önce KUŞANILDI etiketi, menüdeki bayrak değişir; ÇIKAR ile boşalır.
- [ ] Filtreyi aç/kapat: kilitli kartlar kaybolur/görünür; kilitli karta dokun: nasıl kazanılacağı yazar.
- [ ] 640x360'ta kart yazıları kartın dışına taşmıyor (aşağıdaki "Metin sığdırma" bölümüne bak).

### 3) Ekonomi dengesi
- **Jeton yalnızca gerçek para (IAP) ile satın alınır.** Oyun içinde Jeton veren yollar küçük, tablolu ve sunucuda sabittir: günlük giriş, ödüllü reklam, görev / başarım, sezon ödülü, maç sonu (>= 8 dk, günde en çok 3), hesap bağlama bonusu (üretimde kapalı). **Eğitim ödül vermez.** İstemci hiçbir yolda miktar belirleyemez (denetim testi `s1/t47`).
- **Bina fiyat merdiveni yumuşatıldı** (eski eğri tamamen üsteldi: Fabrika 20. bina ~46 milyon). Yeni: ilk **8 bina üstel**, sonrası **doğrusal**.

| Tür | Adım | 1. | 2. | 3. | 4. | 6. | 10. | 20. |
|---|---|---|---|---|---|---|---|---|
| Fabrika | %25 | 55K | 69K | 86K | 107K | 168K | 410K | 1,23M |
| Şehir | %18 | 65K | 77K | 91K | 107K | 149K | 288K | 728K |
| SAM | %20 | 75K | 90K | 108K | 130K | 187K | 387K | 1,03M |
| Liman | %25 | 80K | 100K | 125K | 156K | 244K | 596K | 1,79M |

(Karakol %12, Silo %30.) Fabrika 15K altın/dk verir: 20. Fabrika ~82 dk'da kendini öder; yani yığma hâlâ kendini sınırlar ama patlamaz.

### 4) Konum bulma: ÜSSÜM
- Sağ üstte **ÜSSÜM** düğmesi (44x44): kamerayı toprağının merkezine **700 ms** süzülerek götürür (toprak büyükse tamamını sığdıracak zoom, sınırlar içinde), merkezde kısa bir nabız halkası çıkar, takip modu kapanır. Toprağın kalmadıysa "Toprağın kalmadı." uyarısı.
- **Kendi bölgenin parlak çerçevesi:** haritada yalnızca kendi toprağının dış sınırı açık sarı 2 px çizgi + 1 px hale ile çizilir (komşu ne olursa olsun: rakip, tarafsız, su). Yavaş bir nabızla (alfa 0,7-1,0) canlanır; ÜSSÜM'e basınca 2 sn daha parlak yanıp söner.

**Elle test**
- [ ] Haritayı uzaklara kaydır, ÜSSÜM'e bas: kamera akıcı döner, halka görünür.
- [ ] Zoom out'ta bile kendi toprağın sarı çerçeveyle ayırt edilir; rakip toprağında çerçeve yok.

### 5) Zoom LOD (uzak zoom sadeleştirme)
- Zoom **< 0,75**: yalnızca **renkli bölgeler** (+ kendi çerçeven); bina / harabe / rozet / gölge / köpük / süs YOK.
- Zoom **0,75 - 1,4**: bölgeler + gölge + köpük + binalar ve rozetler.
- Zoom **>= 1,4**: tüm ayrıntı (ağaç, kaya vb. süsler).
- Eşiklerde titreme olmasın diye 0,06'lık histerezis var. Ayrıntı katmanları gizliyken çizilmez (CPU / pil kazancı), köpük animasyonu da durur.
- [ ] Parmakla iki yönde yavaşça zoom yap: eşiklerde süs / bina belirip kaybolur, titremez.

### 6) Bomba eşitleme
- **Dört bomba da (Napalm, Kimyasal, Nükleer, Hidrojen) isabet ettiği yığının TAMAMINI tek vuruşta yıkar; istisna yok.** Kimyasal'ın ilk teslimdeki "tek binaya dokunmaz" istisnası kaldırıldı: dört bombanın hepsi `destroyBuildings: true` (`COMBAT_CONFIG.bombs.types`). Bombaları ayıran şey artık yalnızca yarıçap, asker kaybı, SAM yakalama şansı, harabe süresi, bekleme ve toprağın sahipsiz kalıp kalmaması (Kimyasal toprağı bırakır, diğer üçü sahipsiz yapar).

### 7) TAM DENETİM — bulunan hatalar ve baş tasarımcı revizyonları
**Bulunan ve düzeltilen hatalar**
1. **Hello sınırı çakışması (gerçek hata):** her sahne açılışı `account:hello` gönderiyordu; sunucu sınırı soket başına dakikada 10. Menü/Mağaza/Envanter arasında hızlı gezen oyuncu bir süre "hesap yenilenemedi" görürdü. Düzeltme: istemci yenilemeyi en çok **8 sn'de bir** gönderir (`REFRESH_MIN_MS`); aradaki çağrılar tek bir "kuyruk" isteğe birleşir. Test: `t49`.
2. **Metin taşmaları (30 bulgu):** 568 px genişte "MİSAFİR OLARAK BAŞLA", "GÖREVLER (n)", "GOOGLE (+10 JETON)", "APPLE (+10 JETON)", "ENVANTER" düğmeleri; Mağaza `İŞARETLER` sekmesi; kart alt satırları ("Sezon 1 (Büyük Fetih): Kademe 24", "Başarım: Zafer Koleksiyoncusu", "Ranked: Tuğgeneral"); `Büyük Fetih Kahramanı` / `Dünyanın Efendisi` unvanları; emote alt satırı (anlam + nadirlik). Düzeltme: düğmelere **otomatik sığdırma** (en çok %72'ye küçülür, ikon payı düşülür), kartlarda `fitText` (en çok %70), kısa kazanma metni (`earnText(item, true)`: "Sezon 1: Kademe 24", yalnızca başarım adı; tam metin dokunma bildiriminde), sekme `İŞARET`, emote kartında yalnızca anlam (nadirlik rengi yazı renginde). Test: `t50` (8 sahne x 4 çözünürlük taraması) ve `t51` (sığdırma birim testi).
3. **`addTokens(Infinity)` bakiyeyi tavana (100 milyon) doldururdu.** Çağıran yollar sabit tablolardır (istemci ulaşamaz) ama savunma amaçlı sonlu sayı şartı eklendi. Test: `s1/t47`.
4. **Eski test (`s1/t12`) eski fiyat merdivenini (55/77/108K) bekliyordu;** yeni eğriye göre güncellendi (oyun hatası değil, test eskimesiydi).

**Denetimde SORUN ÇIKMAYANLAR (testle doğrulandı)**
- Jeton yalnızca `AccountStore.addTokens` defter satırından artar (statik tarama); üretimde (Revizyon 40: bayrak ne olursa olsun kapalı) IAP talebi `purchases_disabled` ile reddedilir; istemcinin gönderdiği miktar / toplam yok sayılır; aynı `txId` bir kez öder.
- Kuşanma: sahip olunmayan bayrak / kozmetik kuşanılamaz; kuşan / çıkar Jetonu değiştirmez; her türün tek yuvası vardır, yanlış yuvaya ürün girmez; kazanma-kilitli ve lig-kilitli ürünler Jetonla alınamaz; işaret iki kez alınamaz.
- Sunucu, iç içe yığınları doğru ele alır: yığma, `world:delta` paketli sayı, oda yedeği (diske yazılır, dosyada paketli değer var, geri yüklemede aynı yığın, gelir ve asker kapasitesi aynı), yıkım.
- 18 ağ olayı x 20 bozuk / dev / `__proto__` yükü: hiçbiri işleyici korumasından kaçmadı, hata günlüğüne düşmedi, bakiye artmadı. Hız sınırları çalışıyor (`tutorial:skip` 6/dk, `account:hello` 10/dk, bağlantı seli kesilir).

**Baş tasarımcı revizyonları (sormadan yapıldı)**
- Bina fiyat eğrisi yumuşatıldı (yukarıda). Gerekçe: 20. Fabrika 46 milyon = pratikte sınırsız yığma yoktu, ama 10. bina bile oyuncuyu "bu bir tuzak" hissettirecek kadar uçuyordu.
- Emote kartında nadirlik etiketi kaldırıldı (renk yeterli; 104 px kart taşıyordu).
- Mağaza sekmesi `İŞARETLER` -> `İŞARET` (568 px'te sığmıyordu).
- Düğme metni sığmazsa kesilmek yerine küçülür; böylece gelecekte eklenecek uzun etiketler de taşmaz.

### Testler (Revizyon 28)
- İstemci: `t47` (envanter), `t48` (LOD, çerçeve, ÜSSÜM), `t49` (yenileme kısması), `t50` (taşma taraması), `t51` (sığdırma). Değişen: `t4`, `t5`, `t9`, `t37`, `t41`, `t45`, `t47` (menü satırları, 5 harita katmanı, `İŞARET` sekmesi).
- Sunucu: `t46` (eğitim; ödül yokluğu dahil), `t47` (denetim: Jeton yolları, eğitimde ödül kalmadığının kaynak taraması, kuşanma, bozuk paketler, yığın + oda yedeği). Değişen: `t12` (yeni fiyat eğrisi), `t44` (Kimyasal tek binayı da yıkar). İstemci `t28` (son balon metninde Jeton yok).
- Tüm paketler geçiyor; lint 0 hata (10 eski uyarı). Yeni kod için hedefli bozma (mutasyon) denemeleri yapıldı: `addTokens` sonlu-sayı şartı, düğme ikon payı, ölçek uygulaması, `fitText` tabanı ve kısa kazanma metni bozulunca ilgili test düşüyor. (`t50` sığdırma kodunu değil metin genişliklerini ölçer; sığdırma mantığını `t51` yakalar.)

### Dürüst zayıflıklar (bilinenler)
- **Gerçek cihaz ve Render'da görülmedi.** Sığdırma ölçümü, gerçek Rajdhani / stencil yerine yakın **yedek yazı tipi genişlikleriyle** (Liberation Sans Narrow x1,04, DejaVu Sans Bold x0,95) hesaplandı; gerçek cihazda birkaç piksellik fark olabilir (sığdırma payı bunu emer). Telefonda ilk bakışta 568 / 640 px genişlikte Menü, Mağaza ve Envanter'e bak.
- **Hesap çoğaltmayla bedava Jeton açığı kapatıldı:** eğitim artık Jeton vermediği için yeni hesap açarak Jeton kasılamaz (kalan ücretsiz Jeton yolları günlük giriş / reklam gibi küçük ve sınırlıdır; hesap bağlama bonusu üretimde kapalıdır).
- **Eğitim odası yedeklenmez:** sunucu eğitim sırasında yeniden başlarsa oyuncu eğitimi baştan (ya da atlayarak) yapar; sayaç yine 2 denemeyle sınırlı.
- **IAP makbuz doğrulaması YOK** (TODO). `NODE_ENV=production` iken satın alma kapalıdır; geliştirmede (`NODE_ENV` ayarsız) test satın alması **açıktır**, yani Codespaces'te bedava Jeton alınabilir. Render'da `NODE_ENV=production` olmalı; Revizyon 40'tan beri `ALLOW_TEST_PURCHASES` üretimde yok sayılır (yine de Render'dan silin).
- **Ödüllü reklam doğrulaması (SSV) yok** (TODO); sunucu yalnızca 30 sn aralık + günlük sınır uygular.
- **LOD eşikleri (0,75 / 1,4) ve çerçeve parlaklığı** masa başında seçildi; gerçek parmak hareketiyle ayar gerekebilir (tek yer: `GameScene.js` -> `LOD`).
- **Çok büyük toprakta ÜSSÜM** tüm toprağı sığdırmaya çalışır ama zoom tabanı (0,9) yüzünden en uzak uçlar kadraj dışında kalabilir.
- Yığın uyarı penceresi hâlâ yok; Envanter'de "tümünü kuşan" / set kuşanma yok.

### Revizyon 28 - düzeltme turu (kullanıcı isteği)
1. **Eğitim ödülü koddan tamamen silindi:** `TUTORIAL.rewardTokens` yok, `completeTutorial` Jeton eklemez ve `reward` döndürmez, `tutorial:complete` yükünde ödül yok (yalnızca bayrak yenilenen cüzdan), istemcide ödül alanı / toast / "+N Jeton" metni yok. Takipçide `rewarded / rewardDue` yerine `finished / completionDue`. Eğitim yalnızca bayrağı kapatır.
2. **Tüm bombalar yığını tamamen yıkar:** Kimyasal'ın "tek binaya dokunmaz, 2+ yığını yıkar" istisnası kaldırıldı. `destroyStacks` alanı kalktı; dört bombanın hepsi `destroyBuildings: true`. Kimyasal'ın farkı: toprağı sahipsiz bırakmaz (`neutralize: false`), yarıçap 4, asker kaybı %30.
3. **Haritadaki koyu / siyahımsı lekeler kaldırıldı (kullanıcı isteği):** arazi dokusundaki koyu ağaç üçgenleri (orman), koyu kumul gölgesi (çöl) ve koyu sırt yüzü (dağ) silindi; yalnızca açık ayrıntılar (kumul sırtı, açık sırt yüzü, çimen kıymığı) kalır. Orman yalnızca taban rengiyle (koyu yeşil ton) gösterilir. Renkler ve kıyı gölgesi aynı. Test: `t52` (dokuda koyu dolgu yok). Elle test: [ ] Yakınlaştırınca (zoom >= 1,4) ormanlık bölgelerde siyah benek yok. Not: suya bakan karo kenarlarındaki ince koyu kıyı gölgesi (zoom >= 0,75) bilerek duruyor; o da istenmezse `MapStyle._drawShade` kapatılır.

---

## Revizyon 29 — Hız ve Denge Paketi (Strateji ve Denge Raporu'nun tamamı)

Onaylanan rapordaki 5 grubun tüm değerleri koda işlendi. Tek kaynak: `js/config.js` (`ECONOMY`, `CONSTRUCTION`, `DIPLOMACY`, `buildTimeMs`, `factoryIncomePerMinute`, `conquestRatioMultiplier`) ve `js/systems/Combat.js` (`COMBAT_CONFIG`). Sunucu ve istemci aynı sabitleri kullanır.

### Ne değişti
1. **Saldırı / hareket:** hız 6 + havuz/3000, tavan 16 karo/sn; oyuncu başına toplam en çok 24 karo/sn (tüm saldırıları ortak ölçeklenir); sahipsiz genişleme ~6 sn (20..120 karo/sn); sahipsiz karo maliyeti kademeli 8 (ilk 100) / 12 (100-250) / 20 (250+); deniz çıkarması 5 karo/sn, en az 4 sn; **geri çekilme:** %25 kayıp, asker 3 sn sonra döner, aynı hedef 8 sn kilitli; **yanlış tık payı:** ilk 2 sn'de hiç karo alınmadıysa iptal = kayıpsız; **doğuş koruması** ilk 45 sn (saldırılamaz; oyuncu saldırırsa / bomba atarsa biter).
2. **Ekonomi:** başlangıç 8.000 asker; Fabrika 12K/dk (fiyat 55K), yığında verim %92, %85... ; Liman 15K/dk (fiyat 80K, doğrusal); pasif 5K + 90/karo, 350 karodan sonra yarısı; fetih altını sahipsiz 25 / rakip 250 (hedef >= 2x büyükse x1,5; < yarısıysa x0,5).
3. **İnşa:** iskele (savunmasız, getirisiz, efekt vermez); süreler Savunma Hattı 6, Fabrika 10, Şehir 12, SAM 8, Liman 14, Silo 20 sn; aynı türden her ek bina +%10 (en çok 25 sn); aynı anda en çok 3 inşa; iptal = %50 iade. Yeni dosya: `js/systems/Construction.js`.
4. **Bombalar:** hız Napalm 14 / Kimyasal 12 / Nükleer 10 / Hidrojen 8 karo/sn (en az uçuş 4/5/6/8 sn, en çok 12 sn); hedefe uyarı (`bomb:warning`, siren + "FÜZE GELİYOR!"); aynı anda en çok 2 bomba; yıkıntı süresi 15/20/30/40 sn; bekleme 10/15/25/45 (değişmedi).
5. **Diplomasi:** ateşkes sıradan 90 sn / dereceli 120 sn; teklif ömrü 20 sn; aynı oyuncuya 60 sn yeniden teklif beklemesi; en çok 2 eşzamanlı ateşkes; hain işareti 60 sn; emote beklemesi 8 sn.

### Ortam anahtarları (yalnızca testler için)
- `VANTAGE_BUILD_SCALE=0` inşayı anında bitirir (eski paketler). `VANTAGE_PROTECT=0` doğuş korumasını kapatır. Üretimde ikisi de **ayarsız** olmalı. Sunucu `t48` kendi ortamını kendi yönetir (gerçek davranışı sınar).

### Testler (Revizyon 29)
- Sunucu **`t48`** (185 kontrol, 10/10 kararlı): hız formülü ve 16 / 24 tavanları, sahipsiz genişleme süresi ve kademeli maliyet, geri çekilme (kayıp, 3 sn dönüş, 8 sn kilit), yanlış tık payı, doğuş koruması (saldırılamaz, saldıran korumasını yitirir, bomba yitirtir), deniz hızı, ekonomi sayıları (Fabrika verimi, Liman, pasif, fetih altını ve oran çarpanları), iskele kuralları (getirisiz, savunmasız, 3 eşzamanlı sınırı, iptal iadesi, yıkım reddi), bomba hızları / uyarı / 2 sınırı / yıkıntı süreleri, diplomasi sınırları, oda yedeğinde `constructions`.
- İstemci **`t53`** (iskele paketi çözme, kayıtlar, ilerleme, kart bilgisi, iptal isteği, silo / liman iskelesi sayılmaz, yanıt metinleri, koruma bandı + geri sayım, "FÜZE GELİYOR!", iskele çizimi, ilerleme çubuğu, "İNŞAYI İPTAL ET" iki adımlı düğme).
- Değişen eski paketler (yeni değerlere): sunucu `t6`, `t11`, `t36`, `t44`, `t45`; istemci `t4`, `t5`, `t44`, `t45`. Sunucu `t42`'de silo kurulumu rastgele doğuştan bağımsız hale getirildi (eskiden ~%10 dalgalanıyordu).
- Tüm paketler geçiyor; lint 0 hata. Hedefli bozma denemeleri: silo / liman iskelesi sayma, koruma geri sayımı, iptal düğmesi bağlantısı bozulunca `t53` düşüyor.

### Elle test (telefonda)
- [ ] Maça gir: üstte "DOĞUŞ KORUMASI • N sn • saldırırsan biter" bandı; 45 sn sonra kaybolur.
- [ ] Bir bina kur: iskele çizimi + ilerleme çubuğu; süre dolunca normal ikon. Karta dokun: "İNŞAYI İPTAL ET" iki dokunuşla iptal, %50 altın iadesi.
- [ ] 4 bina kurmaya çalış: 3'ten sonra "En çok 3 bina aynı anda" uyarısı.
- [ ] Saldırıdan geri çekil: 3 sn sonra asker döner; aynı hedefe 8 sn saldıramazsın. Saldırıyı başlatıp hemen (2 sn içinde, karo almadan) geri çekilirsen kayıp yok.
- [ ] Silo bitmeden bomba atılmaz. Rakibe bomba at: hedefte siren + "FÜZE GELİYOR!".

### Dürüst zayıflıklar (bilinenler)
- **Değerler gerçek maçta denenmedi.** Rapordaki sayılar masa başında kod ve otomatik testle doğrulandı; denge hissi (hız, süre, fiyat) ancak gerçek oyunla ayarlanır. Tüm sayılar tek yerde (`config.js`, `COMBAT_CONFIG`).
- ~~Liman yığma doğrusal~~ -> Revizyon 30'da düzeltildi (Liman da 0,92^(n-1) verimle).
- **24 karo/sn tavanı sahipsiz genişlemeyi saymaz**; yalnızca saldırı hızları ortak ölçeklenir.
- **Doğuş koruması pratikte karşılıklı:** herkes ilk 45 sn korunduğu için "saldırırsan biter" kuralı çoğunlukla sahipsiz toprakta değil, korumalı oyuncuya saldırı denemesinde (reddedilir) görülür; AI sonradan katılırsa ya da koruma farklı zamanda biterse devreye girer.
- **Geri çekilme kilidi sahipsiz hedefte de işler** (aynı hedefe 8 sn).
- ~~Altın balonu taban değeri gösteriyor~~ -> Revizyon 30'da düzeltildi (balon sunucunun gerçek tutarını yazar).
- **İskele görseli** yalnızca sahte Phaser ile sınandı; gerçek cihazda çizgi kalınlığı / okunurluk için göz kontrolü gerekir.
- ~~Eğitim inşa adımları yerleştirme anında tamamlanır~~ -> Revizyon 30'da düzeltildi (bina bitince).
- Gerçek cihaz ve Render testleri ertelendi (Codespaces'te telefonla yapılacak).

---

## Revizyon 30 — 3 kritik düzeltme (altın balonu, eğitim + inşa süresi, Liman yığma verimi)

### Ne değişti
1. **Altın balonu artık sunucunun gerçek tutarını yazar.** `Economy.tick` her fetihte cebe giren altını (oran çarpanı x1,5 / x0,5 dahil) oyuncu başına biriktirir; `drainConquestGains()` her tick'te tutarı yuvarlayıp verir; sunucu bunu yalnızca sahibine `combat:events` içinde `{ type: 'gold:gain', owner, amount }` olarak yollar (AI, izleyici ve başka oyuncular almaz). İstemci karo deltasından altın TAHMİN ETMEZ: `ClientWorld` olayı `goldGain` olarak yayınlar, `GameScene` 350 ms içindekileri tek balonda toplar (`update()` bekleyeni bırakmaz). 0,5'ten küçük kırıntılar bir sonraki tick'e kalır, kaybolmaz.
2. **Eğitimde Fabrika / Şehir adımı bina TAMAMEN bitince sayılır.** Sunucu: adım `handleBuild`'de değil, `build:done` olayında (yalnızca binayı kuran oyuncunun eğitiminde) işlenir; iptal edilen / yıkılan iskele hiç saymaz. İstemci (`Tutorial.js`): tamamlanma `countBuilt` ile ölçülür; iskele dikiliyken yeni yer gösterilmez, "Fabrika inşa ediliyor: N sn. Bitince görev tamamlanır." yazar; iptal edilirse yer gösterimi geri gelir. Anında biten inşa (`VANTAGE_BUILD_SCALE=0`, yalnızca test) eski gibi hemen sayılır. Eğitim metni "+15K" yerine gerçek değeri (+12K) `config.js`'ten okur.
3. **Liman yığma verimi:** n. Liman taban gelirin 0,92^(n-1) katını getirir (1,00; 0,92; 0,85; 0,78...), Fabrika ile aynı eğri. `config.js`: `ECONOMY.portStackEfficiency`, `portEfficiency(n)`, `portIncomePerMinute(count)`; sunucu geliri ve kart metni (`stackYieldText('PORT', 3)` = `+41,5K Altın/dk`) aynı fonksiyondan; iskele Liman getiri vermez.

### Testler (Revizyon 30)
- Sunucu **`t49`**: fetih altını paketi (çarpanlar, kırıntı, pasif gelir sayılmaz), gerçek eğitim odasında `gold:gain` toplamı = karo x 25, x1,5'lu fetihte 375 altın cebe de girer, başka oyuncuya gitmez; eğitimde iskele aşaması adımı saymaz, iptal saymaz, bitince sayar, başka insan oyuncunun eğitimine dokunmaz; Liman eğrisi, sunucu geliri (3 Liman, iskele yok sayılır), kaynak taraması.
- İstemci **`t54`**: eğitim iskelede bekler / iptalde yer gösterimi döner / bitince tamamlanır (Fabrika ve Şehir), balon sunucunun tutarını yazar, yabancı / bozuk tutarlar yok sayılır, 350 ms toplama + `update` boşaltma, olay delta'dan önce gelirse kaybolmaz, istemci kaynağı taban fetih sabitlerini okumaz.
- Değişen eski testler: istemci `t4` (balon artık `gold:gain` ile), sunucu `t44` (Liman x3 = +41,5K). Tüm paketler geçiyor; lint 0 hata. Hedefli bozma denemeleri (eğitimde anında sayma, doğrusal Liman geliri, taban altın tutarı, sahiplik süzgeçleri, `countBuilt` -> `countBuildings`, bekleyen balon boşaltma) ilgili testi düşürüyor.

### Elle test (telefonda)
- [ ] Rakibe / sahipsize saldır: "+N Altın" balonundaki sayı, altın göstergesine giren artışla uyuşuyor (kendinden iki kat büyük rakibe saldırınca N, taban 250'nin 1,5 katı).
- [ ] Yeni hesapla eğitim: Fabrikayı bırak -> görev kutusunda "inşa ediliyor: N sn", görev ilerlemez; süre bitince "GÖREV TAMAM". İnşayı iptal edersen yine "Fabrika kur" der.
- [ ] 3 Liman kur: kartta `+41,5K Altın/dk` (45K değil); gelir göstergesi buna uyuyor.

### Dürüst zayıflıklar (bilinenler)
- Balon, aynı tick'teki tüm fetihleri tek tutar olarak bildirir (karo karo değil); yüzen yazı son fethedilen karonun üstünde çıkar.
- Eğitimde oyuncu Fabrikayı yerleştirip süreyi beklemek zorunda: ilk Fabrika 10, Şehir 12 sn; eğitim süresi buna göre uzadı (eğitim maçı sınırı 8 dk, yeterli).
- Liman verim eğrisi Fabrika ile aynı seçildi (0,92); gerçek maçlarda dengesi ayrıca denenmedi.
- İstemci tarafındaki eğitim bekleme yazısı yalnızca sahte Phaser ile denendi; gerçek cihazda yazı kutusu sığması göz kontrolü ister.
- Gerçek cihaz ve Render testleri ertelendi.

---

## Revizyon 31 — Zırh Paketi (sunucu ve veritabanı dayanıklılığı)

Yazılımsal Dayanıklılık Raporu'ndaki kritik maddeler koda işlendi. Oyun kuralları değişmedi; yalnızca hata anında davranış.

### Ne değişti
1. **Zombi oda yok (`server.js`):** `endMatch` artık `try/catch/finally`: ödül / rapor / MATCH_END her oyuncu için AYRI korunur (birinin hatası diğerlerini etkilemez), `destroyRoom` `finally` içinde HER KOŞULDA çağrılır. `settleMatch` oyuncu döngüsünden önce patlarsa, henüz maç sonu almamış bağlı oyunculara sade bir `match:end` (rapor yok, 0 XP) gider. `destroyRoom` adım adım korunur (soket odası, zamanlayıcı, hesap kilidi); biri patlasa bile oda `rooms` tablosundan ve `accountRoom` kilitlerinden kalkar. Son çare `forceRemoveRoom`.
2. **Güvenlik süpürmesi:** dakikada bir `sweepRooms()`: bitişi yarım kalmış (`ended`) oda, oyun nesnesi olmayan `playing` oda, insansız lobi ve var olmayan odaya işaret eden hesap kilidi temizlenir. Oyuncu bitmiş odadan çıkarsa oda hemen silinir. Art arda 30 tick (3 sn) hata veren oda kapatılır (`abandoned`, ödül yok).
3. **Zamanlayıcılar korumalı:** `startMatch` (lobi sayacı + oda dolunca başlatma) `try/catch` içinde; hata olursa oyunculara `lobby:error` (`code: start_failed`) gider, oda temizlenir, süreç düşmez. Lobi sayacı yayını patlasa bile sayaç ilerler ve maç başlar. 30 sn'lik bağlantı kopması bekleme zamanlayıcısı `try/catch` içinde; hata olursa yedek yol oyuncuyu AI'ya devreder, insan kalmadıysa odayı kapatır. `adoptPlayer` önce hesap kilidini kaldırır, sonra AI'ya devreder.
4. **Süreç düzeyi koruma:** `server.js` başında `uncaughtException` / `unhandledRejection` yakalayıcıları: hata günlüğe yazılır, sunucu devam eder. 10 sn içinde 10'dan fazla yakalanmamış hata olursa süreç sağlıksız sayılır: oda yedeği + IP kayıtları + hesaplar diske yazılır ve süreç `exit(1)` ile kapanır (Render / nodemon yeniden açar). `SIGTERM` / `SIGUSR2` kapanışı da her kayıt adımını ayrı korur.
5. **accounts.json zırhı (`database.js`):**
   - **Yazma:** JSON üretilir ve geri okunarak doğrulanır (her kayıt geçerli hesap mı); geçerliyse mevcut `accounts.json` önce `accounts.json.bak` olarak (atomik, fsync'li) yedeklenir; sonra geçici dosyaya yazılır, **fsync**, rename, klasör fsync. Hata olursa eski dosya bozulmaz, geçici dosya silinir, 5 sn sonra kendiliğinden yeniden denenir. Kayıtlı hesaplar varken boş liste yazmayı reddeder.
   - **Okuma:** ana dosya bozuksa (boş, yarım, yapısı yanlış) sıfırdan BAŞLAMAZ: `.bak` yüklenir, bozuk dosya `accounts.json.corrupt-<zaman>` olarak saklanır, sağlam bir `accounts.json` yeniden yazılır. İkisi de kullanılamıyorsa `AccountsCorruptError`: sunucu net bir mesajla `exit(1)` yapar (veri kaybı sessiz olmasın). Bilerek sıfırdan başlamak için `VANTAGE_ALLOW_EMPTY_DB=1` (bozuk dosyalar yine `.corrupt-*` olarak saklanır). Hiç dosya yoksa (ilk kurulum) sorunsuz boş başlar.
   - Bozuk bir ana dosya hiçbir zaman sağlam `.bak`'ın üzerine kopyalanmaz.

### Testler (Revizyon 31)
- Sunucu **`t50`** (45 kontrol): ödül hatası zombi bırakmaz (tek oyuncu / tüm hesap sorguları / herkes ayrılırken / `destroyRoom` içi hata), yedek `match:end` yolu, hata veren oyuncunun hemen yeni maça girebilmesi, art arda tick hatasında oda kapanışı, `startMatch` / lobi sayacı / bekleme zamanlayıcısı / AI devri hataları (süreç düzeyine hiçbir şey sızmıyor), süpürücü (5 durum, sağlıklı odaya dokunmaz), süreç yakalayıcıları (tekil hata sürer, 10 sn'de >10 hata tek güvenli kapanış + hesap yazımı, pencere dışı hata birikmez), kaynak taraması.
- Sunucu **`t51`** (48 kontrol): `.bak` döngüsü ve `.tmp` kalıntısı yokluğu, `write -> fsync -> rename` sırası, doğrulama (BigInt, döngüsel, bozuk `toJSON`), boş liste reddi, yazma hatasında eski dosyanın korunması ve kendiliğinden yeniden deneme, bozuk / boş / silinmiş / yapısı yanlış ana dosyadan `.bak` kurtarma, iki dosya bozukken AÇILMAMA, `VANTAGE_ALLOW_EMPTY_DB`, 60 eşzamanlı değişiklik = 1 yazma, **ayrı süreçte gerçek sunucu açılışı** (kurtarma / `exit 1` / bilerek boş).
- Mutasyon denemeleri: `finally` içinde `destroyRoom`, oyuncu başına izolasyon, yedek `match:end`, `destroyRoom` adım koruması, zamanlayıcı korumaları, AI devrinde kilit sırası, süpürücü kuralları, tick hata sınırı, hata yakalayıcı eşiği, fsync, doğrulama, `.bak` kuralları, boş liste reddi, yeniden deneme, bozuk dosyada açılmama: her biri ilgili testi düşürüyor. Tek hayatta kalan: `okunan metin boş mu` ön kontrolü; `JSON.parse` boş metni zaten reddettiği için davranış farkı yok (yalnızca günlükteki neden metni değişir).
- Tüm paketler geçiyor, lint 0 hata. Ölçüm tekrarı: 60 oyuncu / ~60 eşzamanlı saldırı tick ortalaması 1,3 ms, p95 3,3 ms; 8 maç üst üste: oda sayısı 0, bellek yalnızca hesap sayısıyla büyüyor.

### Elle test (Render / Codespaces)
- [ ] Render'da kalıcı disk + `VANTAGE_DATA_DIR` ayarlı mı? Sunucu günlüğünde `accounts.json` ile birlikte `accounts.json.bak` oluştuğunu doğrula.
- [ ] Sunucuyu durdurup `accounts.json` içine rastgele bir şey yaz, aç: günlükte "son geçerli yedek yüklendi" görülmeli, oyuncular/bakiyeler yerinde olmalı; `accounts.json.corrupt-*` dosyası oluşmalı.
- [ ] Hem `accounts.json` hem `.bak` bozukken sunucu "AÇILMADI" mesajıyla kapanmalı (sıfır hesapla AÇILMAMALI).
- [ ] Bir maçı bitir, hemen yeni maça gir: "zaten bir maçta" hatası çıkmamalı.

### Dürüst zayıflıklar (bilinenler)
- **Doğrulama + yedek her kayıtta ek iş yapar:** 10.000 hesapta (~14 MB) bir kayıt artık yaklaşık 3 kat daha uzun sürer (üretim + geri okuma + `.bak` kopyası + fsync); hâlâ senkron ve tick'i durdurur. Ölçekte (5-10 bin hesap üstü) tek JSON dosyası yerine gerçek veritabanı (SQLite / Postgres) gerekir. Bu pakette yapılmadı.
- **`.bak` yalnızca bir önceki kayıttır** (en çok ~1,5 sn eski). Bellekte oluşan MANTIK hatası geçerli JSON olarak yazılırsa yedek de hemen aynısını taşır; zaman damgalı (saatlik / günlük) yedek eklenmedi.
- **Süreç yakalayıcısı "devam et" der:** `uncaughtException` sonrası süreç durumu tutarsız olabilir. Bu yüzden 10 sn'de 10'dan fazla hata olursa kapanır; tek tük hata sunucuyu ayakta tutar ama kök neden günlükte aranmalıdır.
- **`ipguard.json` ve oda yedeği (`rooms.json`) yazımı** hâlâ eski yöntemle (geçici dosya + rename, fsync yok); kritik değiller (kaybolursa IP sınırı sıfırlanır / maç geri yüklenmez) ama aynı zırh uygulanmadı.
- **Sahte soket ve tek süreçle test edildi:** gerçek socket.io, gerçek disk gecikmesi, Render yeniden dağıtımı ve gerçek elektrik kesintisi denenmedi. fsync'in gerçek disk üzerindeki etkisi yalnızca çağrı sırasıyla doğrulandı.
- **Kalıcı disk hâlâ işletme işi:** Render'da disk bağlanmazsa `.bak` de aynı geçici diskte silinir; kod bunu çözemez.
- Tick süresi izleme / uyarı (rapordaki 6. madde) bu pakette YOK.

## Revizyon 32 — 9 maddelik revizyon: yıllık sezon + Sezon Bileti, mobil dokunmatik, plaka / renk / bayrak, hesap kilidi

### Ne değişti
1. **Sıralama / ÜSSÜM çakışması** giderildi (sıralama kutusu ÜSSÜM'ün altında).
2. **Yıllık sezon:** Sezon 1 = 1 Ocak 2027 (Türkiye saati), 365 gün; Sezon 2 = 2028 (artık yıl, 366 gün). 60 kademe x 1.000 Sezon XP. Sezon numarası Türkiye saatiyle gün anahtarından türer; istemci takvim hesaplamaz (`startsAt` / `endsAt` / `started` sunucudan). Başlamadan önce ekran geri sayımla açılır, XP sayılmaz, bilet alınabilir.
3. **Sezon Bileti (ücretli hat):** 1.200 Jeton, sezonda bir kez, iade yok; +%20 Sezon XP (ham XP, günlük 600 sınırına sayılmaz); ücretli hat 0 Jeton, 6 bayrak + 54 kozmetik; ücretsiz hat 48 Jeton + 7 bayrak + 38 kozmetik. Yeni ağ olayı `account:buySeasonPass` (boş yük; fiyatı sunucu belirler). Ücretli toplama anahtarı `n:kademe:p`. Yeni dosya `js/data/season1.js`.
4. **Hesap kilidi / AYRIL:** istemci kendiliğinden lobiye girmez (`inLobby`), kaybolan `lobby:leave` bağlanınca yeniden gönderilir; sunucuda yeni giriş eski (ölü / hayalet) oturumu devralır.
5. **Mobil dokunmatik:** dokunma hedefi >= 44 (alt bar >= 56), aralık 8-10 px, 10 px kaydırma eşiği, güvenli alan (`js/ui/Layout.js`).
6. **Bayraklar:** 226 bayrağın tamamı kodla çizilir (`js/data/countryFlags.js`, `drawFlag`).
7. **Plakalar:** `js/ui/PlateMetrics.js` (zoom'a ters orantı, yakında şeffaf, "Kmd." kısaltmaları).
8. **Renkler:** mat 60 renk + komşuluk renklendirmesi (`server/colors.js`).
9. **Sezon ekranı** yeniden yazıldı: yatay kaydırmalı Battle Pass düzeni, sol sabit etiket sütunu, sanallaştırılmış sütunlar (yalnızca görünenler çizilir), BİLET AL / BİLGİ pencereleri, "geçen sezonun ödülleri otomatik toplandı" bildirimi.

### Testler (Revizyon 32)
- Sunucu **`t40`** (219): yıllık takvim, sezon XP + bilet bonusu, ücretsiz / ücretli toplama, bilet satın alma (Jeton yetmez, çift alma, bilet sahte alan), sezon geçişinde iki hattın otomatik toplanması, soket sınırları.
- Sunucu **`t52`** (23): hesap kilidi, yeni giriş eski oturumu devralır. **`t59`** (45): mat palet, neon yok, ΔE ayrışması, komşuluk. **`t61`** (74): Sezon 1 VERİ tutarlılığı (60+60 kademe, her ödül katalogda, kademe / hat katalogla birebir, yetim yok, ücretli hat Jetonsuz, nadirlik eğrisi, bilet değer oranı >= 8x, XP hızı: sıradan oyuncu biletsiz bitiremez / biletle bitirir, takvim sınırları ve artık yıl).
- Sunucu **`t13`**, **`t42`**: katalog payı (sezona özel öğeler azınlık) ve varsayılan ad "Kmd.".
- İstemci **`t41`** (306): ClientWorld sezon API'si (istek biçimleri, çöp alan temizliği), `seasonLayout` / `visibleTiers` tüm ekranlarda, sezon ekranı (sanallaştırma, sürükleme / 10 px eşiği, TOPLA, hepsini topla, bilet penceresi: yeterli / yetersiz Jeton, reddedilen nedenler, çift dokunuş, BİLGİ, ön sezon geri sayımı, sezon bitişinde sunucuya sorma, yedek sezon, yeniden boyutlandırma matrisi), menü rozeti, Ranked kalıcı kilidi.
- İstemci **`t50`** (taşma taraması): sezon ekranı 4 çözünürlükte + 6 durum (bilet yok / bilet alındı / ön sezon / yedek sezon / 3 pencere); 120 ödül adının en dar kartta (88 px) sığması; pencere gövdesinin dikeyde sığması. **`t25`**: bayrak LİMİTLİ sayıları; **`t31`**: neon taraması (ulusal bayrak renkleri hariç).
- İstemci **`t55`** (AYRIL kaybolmaz), **`t56`** (dokunma matrisi), **`t57`** (10 px kaydırma eşiği), **`t58`** (plaka), **`t60`** (tüm bayraklar kodla çizilir).
- Mutasyon denemeleri (hepsi ilgili testi düşürdü): `premium_required` korumasını sil, `already_owned` korumasını sil, Jeton düşmeyi sil, bilet bonusunu koşulsuz uygula / hiç ekleme, bilet fiyatını değiştir, bayrak kademesini kaydır, 10 px eşiğini bozmak, sezon notunu kaldır, kart türünü değiştir, olay adını değiştir, eşzamanlı istek korumasını sil. Tek hayatta kalan: `_rewardArt` yedek dalındaki `fitText` (sezon unvanları artık levha çizdiği için o dal sezonda hiç çalışmaz).
- Lint: 0 hata (kalan uyarılar eski dosyalardaki kullanılmayan içe aktarmalar).

### Elle test (telefon, Codespaces)
- [ ] Menü -> SEZON: ekran yatay kayıyor mu (tek parmak), üstte ücretsiz, altta SEZON BİLETİ satırı; kartlara dokununca yanlışlıkla toplama olmuyor mu?
- [ ] 1 Ocak 2027'den önce: "Başlamasına N gün" yazısı, kademe 0, TOPLA yok, BİLET AL çalışıyor.
- [ ] Jeton yetmezken BİLET AL -> pencerede "Eksik" ve JETON AL -> mağaza açılıyor.
- [ ] Yeterli Jetonla SATIN AL -> bakiye 1.200 düşer, yeşil "BİLET AKTİF" rozeti, ücretli kartlar TOPLA olur; ikinci kez satın alma yok.
- [ ] Maç sonu Sezon XP satırı: bilet varken "+%20" ekleniyor mu?
- [ ] AYRIL -> mağazaya git -> geri gel -> oyna: "Bu hesap zaten bir maçta" çıkmamalı.
- [ ] Mağaza -> Bayrak: tüm bayraklar çiziliyor; oyunda plakada aynı bayrak görünüyor mu?
- [ ] Plaka: yakınlaşınca küçülüyor ve yarı saydam; "Kmd." kısaltması.
- [ ] Alt bar düğmeleri parmakla rahat basılıyor; çentikte kenar düğmeleri kesilmiyor.

## Revizyon 33 (fiyatlandırma ve monetizasyon)
**Değişenler:** 7 IAP paketi ($0.99-$99.99), ilk alım bonusu üst sınırı 750, $9.99 = "BİLET + 300 JETON", Destansı 450 / Efsanevi 1.800 / Mikro 25, reklam ödülü 1 Jeton (sınır 5), Destekçi günlük 5 Jeton, Sezon Bileti 1.200 sabit.

### Testler (Revizyon 33)
- Sunucu **`t62`** (67): 7 paketin ilk / sonraki alım tutarları, bonus üst sınırı (60, 190, 350, 750 ...), sahte paket / sahte tutar / test alımı kapalı, bilet + 300, 1.050 ile bilet alınamaz (150 eksik), ön sezonda bilet, reklam 5 x 1 = 5, Destekçi +5, fiyat merdiveni (Destansı 400-700, Efsanevi >= 1.500), mikro katman (9 ürün, 25 Jeton, satın alma), set fiyatı, emote 450, ads-only bilet 240 gün.
- Sunucu **`t10`, `t13`, `t15`, `t45`, `t61`** yeni değerlere uyarlandı (paket merdiveni, bonus, Destekçi 5, emote 450, mikro fiyat istisnası).
- İstemci **`t61`** (yeni): IAPService paket listesi, ilk alım toplamları, bilet etiketi, "Jetonun yetmiyor" önerisi, satın alma isteği yalnızca paket + işlem kimliği, reklam durumu.
- İstemci **`t16`, `t25`, `t30`, `t32`, `t45`** güncellendi; yeni denetimler: bilet plakası kartın içinde ve fiyat düğmesinin üstünde (5 ekran boyutu, hem vitrin hem Jeton sekmesi), ilk alım başlığında "en fazla 750".
- Mutasyon denemeleri (hepsi testi düşürdü): bonus üst sınırını sil / 760 yap, reklam ödülünü 2 yap, Destansı 900 yap, mikro 30 yap, paketi sil / miktarını değiştir, bilet fiyatını 1.300 yap, `ticketLeft` null yap, plaka konumunu bozup fiyat düğmesine bindir, ilk alım başlığındaki sınırı sil, `popularId`'i eski pakete çevir.
- Lint: 0 hata.

### Elle test (telefon, Codespaces)
- [ ] Mağaza -> JETON: 7 paket görünüyor, $9.99 kartında "EN POPÜLER" ve altın "BİLET + 300 JETON" plakası fiyat düğmesine binmiyor; $99.99 kartında "EN AVANTAJLI".
- [ ] İlk alım başlığı "İLK SATIN ALIMA %50 BONUS! ... (en fazla 750)"; $19.99 kartında "3.300 + 750 BONUS", toplam 4.050.
- [ ] $9.99 satın al (test): +2.250 Jeton (ilk alım), sonra Sezon Bileti 1.200 alınır, 1.050 kalır. İkinci $9.99: +1.500.
- [ ] Reklam İzle düğmesi "+1 JETON KAZAN", günde 5 kez, her biri +1.
- [ ] Mikro unvanlar (ör. Demir Yumruk) 25 Jeton; Destansı kozmetikler 400-700; Efsanevi bayraklar 900, Efsanevi kozmetikler 1.500+.
- [ ] Jeton yetmezken "JETONUN YETMİYOR" önerisi en küçük yeterli paketi gösteriyor; küçük ekranda (568x320) vitrin ve Jeton sekmesinde kartlar taşmıyor.

## Revizyon 34 (Giriş, Ayarlar, hesap bağlama / silme)
**Değişenler:** `AuthScene` (ilk sahne), `SettingsScene` (menüde sağ üst dişli), `account:link` / `account:logout` / `account:delete`, misafir verisinin bağlanan hesaba aktarılması, kalıcı hesap silme, yasal metin pencereleri, v1.0.0.

### Testler (Revizyon 34)
- Sunucu **`t63`** (73): bağlama (yerinde bağlama, tekrar bağlama, ikinci kimlik reddi, geçersiz sağlayıcı / kimlik, ham kimliğin saklanmaması, cüzdanda `link` bilgisi ve özetin sızmaması), `auth_bonus` yalnızca bağlı hesaba, oturumsuz cihazda hesaba geçiş + 5 cihaz anahtarı sınırı, birleştirme (Jeton / XP toplanır, bayrak + kozmetik birleşimi, ilk alım / reklam kaldırma / bonus bayrakları, işlem kimlikleri, maç sayaçları, misafir kaydı silinir), kalıcı silme (bellek + `accounts.json` + `.bak`, yeniden başlatma sonrası, son hesap, yazma hatasında geri alma), soket olayları (bağla / çıkış / yeni cihaz / birleştirme / maçta reddetme / devre dışı / hız sınırı / yanlış anahtarla silme / kimlik bilgisiyle silme / odadayken silme / ikinci soketin düşmesi), eski kayıt yükleme ve çift bağlantı temizliği.
- Sunucu **`t3`, `t27`** güncellendi (bonus artık bağlı hesaba); **`t47`** (kaynak denetimi) birleştirmenin Jeton'u `addTokens` ile eklemesini zorunlu kıldı.
- İstemci **`t62`** (313, yeni): `ClientWorld` (`link` -> auth, `resetProfile`), `Network` (ertelenmiş misafir hesabı, `startGuest` / `setAccount` / `clearAccount`), `AuthService` (bağla: sabit test kimliği, kimlik bilgisi değişimi, hata metinleri; çıkış: çevrimdışıyken soket yenileme; silme: çevrimdışı = hiçbir şey silinmez), `AuthScene` (tam istenen uyarı cümlesi, düğmeler, yasal pencereler, bağlı hesapta atlama, 6 ekran boyutu yerleşim), `SettingsScene` (kaydırıcılar, sessize alma, hesap akışları, onay pencereleri, sayfalı yasal metin, 6 boyut x misafir / bağlı yerleşim, pencerelerin ekrana ve düğmelerine sığması), `MenuScene` (dişli, eski giriş düğmeleri yok, v1.0.0), yasal metin uzunlukları.
- İstemci **`t41`** (menü yerleşimi: giriş satırı yok, dişli sağ üstte) ve **`t50`** (metin taşması taraması: Giriş + Ayarlar + tüm pencereler x 4 çözünürlük) güncellendi.
- Mutasyon denemeleri (hepsi testi düşürdü; bir zayıf nokta bulunup teste eklendi): ikinci kimlik reddini kaldır, birleştirmede Jeton / işlem kimliği / ilk alım bayrağını atla, misafir kaydını silme, silmede ikinci yazmayı (.bak) kaldır, silme geri alma / kimlik dizinini temizleme, bonus için bağlı koşulunu kaldır, ek cihaz anahtarı doğrulamasını kaldır, bağlama anahtarını (auth_disabled) kaldır, maçta bağlamayı serbest bırak, silmede anahtar doğrulamasını atla, çıkışta soket bağını çözme, silme hız sınırını sil, istemcide `clearAccount` / `setAccount` / erteleme koruması / profil temizliği / otomatik giriş atlama / uyarı metni / onay düğmesi rengi / pencere açıkken kilit / kaydırıcı sınırı / sürüm numarası.
- Lint: 0 hata (10 eski uyarı, Revizyon 34 dosyalarında uyarı yok). Toplam: sunucu 32 paket 2.099 kontrol, istemci 37 dosya 2.695 kontrol, hepsi geçti.

### Elle test (telefon, Codespaces)
- [ ] Uygulamayı ilk açış: yükleme ekranından sonra Giriş ekranı. "MİSAFİR OYNA" büyük, "HESABI BAĞLA" altında, uyarı cümlesi turuncu ve okunur, altta "Gizlilik Politikası" · "Kullanım Şartları". Yatay modda (ve 568x320 gibi küçük ekranda) hiçbir şey taşmıyor, alt bağlantılar parmakla rahat basılıyor.
- [ ] MİSAFİR OYNA -> Ana Menü; sağ üstte dişli (SES düğmesinin sağında). Uygulamayı kapatıp aç: Giriş ekranı yine gelir (misafir); HESABI BAĞLA ile bağla -> test penceresi -> "Hesap bağlandı" + Jeton bonusu (yalnızca sunucuda açıksa) -> Menü. Kapatıp aç: bu kez Giriş ekranı GÖRÜNMEZ, doğrudan Menü.
- [ ] Ayarlar: Müzik ve Efekt kaydırıcıları parmakla sürükleniyor (müzik anında değişiyor, efekt bırakınca örnek ses çalıyor); SESİ KAPAT / AÇ; GERİ ile menüye dönüş.
- [ ] Veri aktarımı: yeni bir tarayıcı profilinde / gizli sekmede misafir oyna, birkaç Jeton / XP kazan, HESABI BAĞLA (aynı cihaz kimliği değilse yeni hesap): veriler kaybolmamalı. Sonra çıkış yapıp aynı test kimliğiyle tekrar bağla: Jeton / XP / kozmetikler geri gelmeli.
- [ ] Birleştirme: hesabı bağlı ve ilerlemeli bir tarayıcıda çıkış yap; başka bir misafirle oynayıp Jeton kazan; aynı test kimliğiyle HESABI BAĞLA (test kimliği yalnızca bu tarayıcıda sabit olduğundan aynı tarayıcıda dene): misafir Jetonu hesaba eklenmeli, toast "misafir ilerlemen hesabına eklendi".
- [ ] ÇIKIŞ YAP (misafir): kırmızı onay, "ULAŞAMAZSIN" uyarısı; VAZGEÇ hiçbir şey yapmaz; onaylayınca Giriş ekranı ve menüde Jeton 0. ÇIKIŞ YAP (bağlı): "hesabın silinmez" metni, onaylayınca Giriş ekranı.
- [ ] HESABI SİL: onay penceresi (GERİ ALINAMAZ); onayla -> Giriş ekranı. Sunucu veri dosyasında (`server/data/accounts.json` ve `.bak`) hesap kimliğinin kalmadığını kontrol et. Sunucuyu kapatıp (çevrimdışı) HESABI SİL dene: "Sunucuya bağlı değilsiniz" ve HİÇBİR ŞEY silinmemeli.
- [ ] Yasal: iki metin penceresi (Giriş ekranında ve Ayarlar'da) sayfa sayfa gezilir, ÖNCEKİ / SONRAKİ / KAPAT düğmeleri çalışır, yazı küçük ekranda pencereden taşmaz.
- [ ] Sürüm: Ayarlar'ın sağ alt köşesinde "v1.0.0" (menüde de).

## Revizyon 35 (13 madde: giriş, Ranked, ayarlar, katalog, gelir stratejisi, liman sistemi)

### Otomatik testler
- Toplam: sunucu **37 paket 2.680 kontrol**, istemci **44 dosya 3.906 kontrol**, hepsi geçti. Lint: 0 hata (11 eski uyarı).
- Aşama D2 / D3 (gelir): sunucu **`t66`** (çeyrek sezon, Elit / Komuta, Kademe Atlatma, 124 mağaza yolu) ve **`t67`** (Başlangıç / Haftalık / Maaş Kartı / Arşiv: veri, durum, sunucu motoru, birleştirme + hesap bağlama, kalıcılık, soket yolu; 124 kontrol). İstemci **`t67`** (Sezon ekranı, 116) ve **`t68`** (teklifler sayfası, ödeme akışları, ön kontroller, arşiv sayfalama, 5 ekran boyutu; 132).
- Aşama D4 (cila): istemci **`t69`** (bölüm renk tablosu: benzersiz vurgu, okunur başlık >= 4,5:1; 7 ekran + Ayarlar'da aynı şerit; menü düğme renkleri; Menü Jeton düğmesi (Mağaza JETON sekmesi, meşgulken yok sayma, hediye simgesi, teklif rozeti); 5 ekran boyutunda yerleşim; ULTRA SET kartları: en üstte 3, etiket, 20.000 yazımı, 12 parça sıra genişliği; 9 sekme dokunma hedefleri).
- Aşama E (liman): sunucu **`t68`** (106 kontrol): yapılandırma + geometri; liman / rıhtım / zamanlama / yük formülü / varış bölüşümü; hedef seçimi (aynı deniz, mesafe sınırları, yabancı öncelik, kendi limanı x0,6); savaş gemisi doğrulamaları (liman yok, iskele, başkasının limanı, elenmiş, 24.999 altın, çift gemi, oyuncu başına 2) + batma (liman yıkıldı / el değiştirdi / sahip elendi); gümrük (yönlendirme, ücret %45, net yükün bölüşümü, muafiyetler: kendi gemi, kaynak / alıcı biz, müttefik, menzil dışı, sapma sınırı, sonradan kurulan gemi, gümrükten önce batma, sahip elendi); varış kenar durumları; kayıt / geri yükleme + bozuk yedek; olay süzgeci (uzaktaki savaş gemisi sahibi gümrük olayını alır); gerçek maçta `action:warship`, `world:stats` listesi, oda yedeği (`applyGame`), sunucu döngüsünün ticareti işletmesi.
  İstemci **`t70`**: `world:stats` listesi, `warshipState` / `requestWarship`, tüm bildirimler (gümrük, ticaret seyreltme, konuşlandırma, batma, ret metinleri), HUD liman kartı (düğme etiketi / etkin-pasif / HAZIR / rakip limanı / iskele / karışık yığında 3 düğme), gemi animasyonu (tek ve iki ayaklı rota), savaş gemisi işaretleri (halka yalnızca benimkinde, kaldırma, yeni maç temizliği), gemi skini (sahibin boyası, yön aynalama, yakınlaştırma ölçeği, `drawShipHull`).
- Güncellenen eski testler: c1 `t16`, `t9`, `t25`, `t45`, `t66` (9 mağaza sekmesi, ULTRA SET, GameScene içe aktarma denetimi); s1 `t47` (`addTokens` çağıranlar listesi).
- Mutasyon denemeleri (yeni kod): gümrük oranı, muafiyet koşulları, menzil çarpanı, sapma sınırı, savaş gemisi sınırları, liman başına gemi sınırı, toplam gemi sınırı, deniz havzası denetimi, batma koşulları, alıcı sahibinin güncel sahibe ödenmesi, `warOwner` süzgeci, oda yedeği yükleme, sunucu döngüsü ticaret çağrısı, HUD düğmesi etkinliği / `built` koşulu, istemci sınırları, gemi yönü / ölçeği / skini, Jeton düğmesi, menü düğme renkleri, ULTRA SET etiketi, şerit sabitleri. Bulunan zayıf noktalar (menzil çarpanı, sapma sınırı, liman başına sınır, yabancı öncelik, yedek yükleme, döngü çağrısı, yön işareti) teste eklendi; hepsi artık testi düşürüyor.

### Elle test (telefon, Codespaces) — Revizyon 35 yeni maddeler
- [ ] **Menü Jeton düğmesi:** Jeton bloğuna ("+" kutulu) dokun -> Mağaza JETON sekmesinde açılır. Büyük bakiyede ("123K") yazı "+" kutusuna binmiyor. MAĞAZA düğmesinde teklif varsa hediye simgesi görünür.
- [ ] **Bölüm renkleri:** Mağaza altın, Envanter yeşil, Görevler turuncu, Sezon buz mavisi, Ranked mor, Liderlik gümüş, Profil kırmızı, Ayarlar çelik; hepsinde aynı şerit (GERİ solda, başlık hemen yanında) ve 568x320 gibi küçük ekranda GERİ parmakla rahat basılıyor.
- [ ] **Mağaza > SETLER:** en üstte 3 ULTRA SET (köşe etiketi, parlak çerçeve, 20.000 JETON, 12 parça noktası); satın alma onayı "20.000 Jeton" yazar; Jeton yetmezse eksik miktar görünür.
- [ ] **Mağaza > TEKLİF:** Başlangıç Paketi (kalan gün), Haftalık Teklif (geri sayım), Maaş Kartı (satın al / günlük al / yenile), Arşiv (Sezon 2'ye kadar boş). Test ödemesi (IAP test modu) akışı; satın alma sonrası kart "ALINDI" olur.
- [ ] **Liman (Aşama E):** bir kıyıya Liman kur (inşa bitsin). Limanına dokun: kartta "SAVAŞ GEMİSİ 25K" + YIK. Dokun -> altın düşer, "Savaş gemisi hazır", liman yanında gemi ve açık mavi gümrük halkası görünür; düğme "SAVAŞ GEMİSİ HAZIR" olur (pasif). Bir limanda ikinci, toplamda üçüncü gemi reddedilir (toast).
- [ ] **Ticaret:** iki liman (kendi ya da başkasının, aynı deniz) arasında yaklaşık 15-25 sn sonra küçük gemiler gidip gelir; varışta "Ticaret: +X altın" (en çok 8 sn'de bir) ve harita üstünde kayan "+X". Altın sayacı artar.
- [ ] **Gümrük:** iki oyuncu / bir oyuncu + AI ile: rakibin ticaret gemisi rotası senin savaş geminin halkasından geçiyorsa gemi limanına sapar; "Gümrük: +X altın" ve rakipte "gümrüğüne takıldı" bildirimi. Kendi gemin ve müttefikin gemisi sapmaz.
- [ ] **Skin:** Envanter'de bir GEMİ skini kuşan; maçta ticaret ve savaş gemin o boyada görünür; batıya giden gemi aynalanır.
- [ ] **Batma:** savaş gemisi bulunan limanı yık / kaybet -> "savaş gemisi battı" bildirimi, gemi ve halka kaybolur.

## Revizyon 36 (mağaza sırası, genişleme, Şehir etkileri, gemi rotaları, giriş ekranı, harita yeniden çizimi)

### Otomatik testler
- Toplam: sunucu **38 paket 2.742 kontrol**, istemci **46 dosya 4.065 kontrol**, hepsi geçti. Lint: 0 hata (11 eski uyarı).
- Sunucu **`t71`** (SeaPath: rota geçerliliği, belirleyicilik, 400 rastgele çift, ticaret / çıkarma entegrasyonu; bölüm E: 115 limanlı odada tick süresi tavanı + rota denetimi sınırı, kopma düzeltmesi), **`t72`** (Şehir etkileri: +25K kapasite, 10.000 garnizon ve kapasite sınırı, Şehir başına +%5 üretim (en çok +%50) gerçekten uygulanıyor, `city:recruits` olayı alanları, yığın 3 Şehir, süreli inşada olay yalnızca bitişte, kabile / elenmiş sahip, başka bina garnizon vermez; 36 kontrol).
- İstemci **`t72`** (harita çizimi, ~56 kontrol: geometri, belirleyicilik, ızgara izi yok, basamaklanma yok (maxJump <= 3), düz kenarın organik dalgası, sahip rengi mantıkla uyumlu, kenar yumuşatma, iç gölge, su gradyanı / köpük, kendi bölgen çizgisi, parça kuyruğu (ortada 1, köşede 4 parça; durağan katman yeniden çizilmez), bütçe ve kamera odağı sırası, sınır / desen / tema geçersiz kılma, kod hijyeni), **`t73`** (mağaza sıralaması saf işlevler + SIRALA şeridi, `city:recruits` istemci işleyicisi (toast / asker / kapasite / olaylar), HUD yeşil yanıp sönme, GameScene "+N ASKER", `shutterTo` / `openShutters`, menünün `{ entry: true }` açılışı; 54 kontrol), **`t62`** (giriş ekranı: ilk açılış tanıtımı, yerleşim, logo, kamuflaj, emoji yok, geçiş).
- Güncellenen eski testler: istemci `t4`, `t5`, `t37`, `t41`, `t42`, `t44`, `t48`, `t52`, `t64`; sunucu `t6`, `t44` (yeni adlar / metinler, harita katmanı, 3+2 menü ızgarası, genişleme tavanı beklentileri).
- Mutasyon denemeleri (yeni kod): Şehir üretim çarpanı tavanı, garnizon miktarı, çarpanın üretime uygulanması, `_onBuilt` Şehir koşulu, kabile koşulu; mağaza sırası (kazanılan ürün sona, azalan sıra, kaydırmanın başa dönmesi); ClientWorld Şehir olayı (sahip koşulu, istatistik güncellemesi); HUD yeşil yanıp sönme; `shutterTo` çift tetikleme koruması, `entry` bayrağı; menü kapak açılışı; kamera 1,06 yakınlaşması. Tümü yakalandı. Harita çizimi için yalnızca görsel yuvarlaklık (smoothstep) mutasyonu hayatta kaldı (aşağıya bakın).

### Elle deneme listesi (gerçek cihazda sizin tarafınızda)
- [ ] **Giriş ekranı:** ilk açılışta "NASIL OYNANIR" kendiliğinden açılır, kapatınca bir daha açılmaz (düğmeyle açılır). Logo 568x320 gibi küçük ekranda okunur; kartlar taşmaz.
- [ ] **Geçiş:** MİSAFİR OYNA / HESABI BAĞLA sonrası iki çelik kapak kapanır, menü açılırken ayrılır; takılma yok. Ayarlar'da "hareketi azalt" açıkken kısalır.
- [ ] **Harita:** sınırlar yumuşak ve dalgalı, ızgara çizgisi görünmüyor; kıyıda köpük ve iç gölge; kendi bölgenin çizgisi okunur. Kaydırma / yakınlaştırmada takılma yok; ilk açılışta parçalar kısa sürede dolar. Telefon ısınması ve FPS'i Düşük / Orta / Yüksek profillerde bakın.
- [ ] **Şehir:** Şehir bitince "ŞEHİR HAZIR: +10.0K asker geldi..." bildirimi, asker sayacı yeşil yanar, haritada "+10.0K ASKER" yazısı; kapasite +25K.
- [ ] **Mağaza:** her sekmede en ucuz ürün üstte; SIRALA şeridine dokununca sıra döner; SETLER'de ULTRA SET'ler üstte kalır.
- [ ] **Menü:** HIZLI OYUN ilk düğme, DERECELİ ikinci; Misafir hesap yazısı LP yazısıyla çakışmaz; beş kutucuk ikon üstte.
- [ ] **Gemiler:** ticaret ve çıkarma gemileri karadan geçmez, kıyıyı dolanır.
- [ ] **Genişleme:** sahipsiz toprağa %10 geç oyunda artık dev alan almaz.

## Revizyon 37 (giriş ekranı, Günün Teklifi, bağlantı teşhisi, mağaza çipi)

### Otomatik testler
- Toplam: sunucu **41 paket 2.807 kontrol** (`t72` Şehir etkileri 38, `t73` sağlık izleme 10 de koşucuya eklendi), istemci **48 dosya 4.163 kontrol**, hepsi geçti. Lint: 0 hata (11 eski uyarı).
- İstemci **`t62` bölüm E** (yeni AuthScene: OYNA / HESABI BAĞLA / NASIL OYNANIR, otomatik rehber YOK + YENİ rozeti, uyarı cümlesi, 6 ekran boyutunda yerleşim (düğmeler içeride ve çakışmasız, uyarı satırı, 44 px alt bağlantılar, logo ölçeği, slogan tek satır), kamuflaj yedek zemin, harita kipi (kayma, büyüme, yeniden boyutlandırma, temizlik), harita kurulamazsa yedek, `{ entry: true }` geçişi, hesap bağlama başarı / ret / iptal, bağlı hesapta ekranı atlama), **`t74`** (TitleWorld: `pickSeeds` belirleyici / iç kara / uzaklık, `TerritoryGrowth` tavan / yalnızca kara / üzerine yazmama / belirleyici / sınırsız büyümede su yok, `driftAt` ekranı hep kaplar / kenar açılmaz / yumuşak / telefonda <= 8 px, yaşam döngüsü, sakin kip, yok ettikten sonra güvenli), **`t73`** G bölümü (bağlantı teşhis yazısı), **`t25`** (Günün Teklifi: ülke / tarihî bayrak yok, yalnızca efsanevi, üst üste tekrar yok), mağaza çipi dokunma testleri.
- Mutasyonlar (yakalandı): büyüme sahiplik / kara koşulları, tavan, kamera yakınlaşma çarpanı, sakin kip, tick sınırı, ölçek, tohum uzaklığı; sunucu `healthMon` gecikme eşiği. Yakalanamayan: yok edildikten sonra `_applyDrift` koruması (resize koruması zaten engelliyor, eşdeğer).

### Elle deneme listesi (gerçek cihazda sizin tarafınızda)
- [ ] **Giriş ekranı:** arkada harita yavaşça kayıyor, renkli bölgeler büyüyor; "VANTAGE" küçük telefonda okunuyor; OYNA parmakla rahat basılıyor; HESABI BAĞLA ve NASIL OYNANIR yan yana; uyarı cümlesi görünüyor.
- [ ] **Performans:** giriş ekranında FPS ve ısınma; takılıyorsa Ayarlar'da kaliteyi Düşük yapın (kamuflaj zemin) ve bildirin.
- [ ] **NASIL OYNANIR:** ilk açılışta kendiliğinden AÇILMAZ, düğmede YENİ rozeti var; açınca rozet kalkar.
- [ ] **Geçiş:** OYNA sonrası çelik kapaklar kapanıp menüde açılır.
- [ ] **Günün Teklifi:** ülke / tarihî bayrak çıkmaz; bayrak çıkarsa efsanevidir.
- [ ] **Mağaza SIRALA çipi:** telefonda rahat dokunuluyor.
- [ ] **Bağlantı:** menü / HUD'da kopma olursa "(deneme N • sebep)" yazısını not edin; Render günlüğünde `[sağlık]` satırlarına bakın.

## Revizyon 38 (Render tek servis dağıtımı)
- Yeni testler: sunucu **`t74`** (clientHost: yol çözümü, dist yoksa bağlanmaz, önbellek başlıkları, çift bağlama reddi, dosya sistemi hatası, `/health` önce, joker yol yok), istemci **`t75`** (`resolveServerUrl`: same-origin, Capacitor, sondaki `/`, boş / geçersiz değer). Mutasyonlar yakalandı.
- Elle deneme: Render'da dağıtım sonrası Logs'ta "İstemci yayında", `/health` ve `/` adreslerini açın; telefondan oyuna girin, menüde "Sunucu: bağlı" yazsın; Ayarlar'dan HESABI BAĞLA ve Mağaza test ödemesi (test bayrakları açıkken) çalışsın.

## Revizyon 39 (Mobil UI/UX: dokunma hedefleri, baş parmak bölgesi, güvenli alan, İNŞA menüsü)

### Otomatik testler
- Toplam: sunucu **41 paket 2.807 kontrol** (değişmedi), istemci **49 dosya 4.268 kontrol**, hepsi geçti. Lint: 0 hata (11 eski uyarı; bu revizyonda eklenen uyarı yok).
- Yeni **`t76`**: `classifyGesture` sınırları (12 px dokunmatik / 6 px fare / 400 ms / çimdik), `dockRowLayout` (11 genişlik x 4 çentik düzeni: aralık >= 8, kenar payı, yüzde >= 48, GERİ ÇEK >= 16), `applySafeViewport` (çentik, yön değişimi, kamerasız sahne), `hitPadFor`, 10 sahnenin kaynak denetimi.
- **`t56`** baştan yazıldı: 7 ekran boyutu x 3 çentik x 11 HUD durumu (oyun, seçim, saldırı var, bomba / işaret / MENÜ / İNŞA menüsü, yer seçme, ayrıl penceresi, ittifak teklifi, sıralama açık): boyut >= 48, ana eylem >= 56, kesişme yok, aralık >= 8, tehlikeli düğmeler >= 16, baş parmak bölgesi, güvenli alan, panel çakışmaları, tehlike bayrakları.
- **`t57`**: tap / pan eşikleri (dokunmatik 11 px tap, 13 px pan; fare 5 / 7 px), yer seçerken kaydırma ve çimdik hayaleti oynatmaz. **`t4` / `t44`** yer seçme akışı (İNŞA → kart → dokun → İNŞA ET / İPTAL), yığına ekleme, yetersiz altın; **`t54`** eğitim aşamaları; **`t19`** sıralama kutusu kapalı / açık; **`t62`** HESABI SİL ayrı satır + 24 px; **`t41`** SES / AYARLAR dokunma alanı; **`t5`** SES paneli ölçüleri.
- Mutasyonlar (22, hepsi yakalandı): dokunma / fare eşiği, uzun basma, çimdik, `TOUCH.min`, bomba düğmesi aralığı, İNŞA menüsü başlığı, sütun boşluğu, tehlike bayrakları, yer seçme modu, `classifyGesture`, HESABI SİL mesafesi, SES / AYARLAR aralığı, SES paneli ölçüleri, eğitim kutusu gizleme, sıralama varsayılanı.

### Elle deneme listesi (gerçek cihazda sizin tarafınızda)
- [ ] **Alt çubuk:** sol baş parmakla yüzde düğmelerine, sağ baş parmakla BOMBA AT / İNŞA'ya eli kaydırmadan basabiliyor musunuz? Yanlış düğmeye basma oluyor mu? (Oluyorsa hangi ikili: not edin.)
- [ ] **GERİ ÇEK** ortada, iki yanından 16 px uzakta: yanlışlıkla basılıyor mu?
- [ ] **Harita alanı:** alt çubuk tek satır olduğu için harita daha geniş görünüyor mu? Yazılar okunuyor mu?
- [ ] **İNŞA:** İNŞA düğmesi → büyük menü → kart → haritaya dokun → yeşil / kırmızı hayalet → İNŞA ET. 4 dokunuş yavaş mı? Hayalet parmakla rahat yer değiştiriyor mu? İPTAL çalışıyor mu? Yer seçerken haritayı kaydırınca hayalet yerinde kalıyor mu?
- [ ] **Kaydırma / dokunma:** haritayı parmakla sürüklerken yanlışlıkla karo seçiliyor veya saldırı başlıyor mu? (12 px eşik çok mu, az mı: bildirin.)
- [ ] **MENÜ:** sağ üstte tek düğme; içinde SES AYARLARI, DEVAM ET, OYUNDAN AYRIL (en altta, boşluklu) ve ayrıca onay penceresi.
- [ ] **SES paneli:** kaydırıcılar parmakla rahat; SESİ KAPAT / TİTREŞİM düğmeleri büyük.
- [ ] **SIRALAMA:** varsayılan kapalı ("#sıra %pay"); başlığa dokununca liste açılıyor; tercih hatırlanıyor.
- [ ] **Çentikli telefon (iPhone / delikli Android) yatay:** HUD ve tüm menü ekranlarında yazı / düğme çentiğe veya yuvarlak köşeye girmiyor mu? Kenar şeritleri koyu mavi mi?
- [ ] **Ayarlar > HESAP:** HESABI SİL, ÇIKIŞ YAP'tan ayrı ve aşağıda; basınca onay penceresi çıkıyor.
- [ ] **Eğitim:** ilk maçta İNŞA düğmesine ok, sonra karta ok, sonra haritada parlayan halka; İNŞA ET'e basınca görev tamamlanıyor.

## Revizyon 40 (Mağazasız güvenlik ve stabilite sertleştirmesi)

### Otomatik testler
- Toplam: sunucu **42 paket 2.879 kontrol**, istemci **50 dosya 4.371 kontrol**, hepsi geçti. Lint: 0 hata (11 eski uyarı; yenisi yok). Sunucu paketleri `VANTAGE_TUTORIAL=0 VANTAGE_PROTECT=0 VANTAGE_BUILD_SCALE=0` ile koşar.
- Yeni sunucu **`t78`** (72): A) `envGuard` matrisi (NODE_ENV büyük / küçük harf, her barındırma değişkeni tek başına, `VANTAGE_FORCE_PRODUCTION`, `ALLOW_*` her yazılışta kilitli, uyarı metinleri); B) `AccountStore` üretim kilidi (opts ne olursa olsun bağlama / bağlama ödülü / `claim('iap')` kapalı, hiçbir ürün Jeton vermez, `serverProduction` cüzdanda, `process.env`'den otomatik algılama); C) sunucu entegrasyonu: üretim + iki bayrak açık, Render (NODE_ENV'siz) ve geliştirme sunucuları ayrı ayrı açılır (satın alma / bağlama / ödül sonuçları, açılış uyarıları, geliştirmede eski davranış korunur); D) `net:ping` (ack biçimleri, hız sınırı aşılsa da HER çağrıya ack, bozuk argümanlar); E) gerçek iki oyunculu maçta `world:snapshot`: maç başı yayında `diplomacy` yok, yeniden bağlanmada güncel ittifak + hain + gelen teklif, kopukken bozulan ittifak ve süresi dolan teklif "hayalet" olarak kalmaz, üçüncü kişi başkasının ittifakını görmez, süresi dolanlar listelenmez.
- Yeni istemci **`t77`** (103): A) ayrı süreçlerde ÜRETİM koşulları (define=false + sahte DOM bombası; tarayıcıda tanım YOK; geliştirme sunucusu): IAP / Auth / Ads sağlayıcısız, `enabled=false`, varsayılan mod 'live', satın alma / giriş / reklam `not_configured`, TestUI işlevleri etkisiz ve DOM'a hiç dokunmaz; B) sunucu üretimdeyse (`wallet.serverProduction`) geliştirme istemcisinde de servisler kapanır ve hiçbir istek gitmez; C) `Network.probe()`: ack → canlı, 2 sn sessizlik → zombi (gerçekten ~2 sn bekler) → zorla yenileme, oturum / hesap alanları korunur, durum IDLE'a düşmez, yeni bağlantıda hello + `session:resume`, başka paket gelirse canlı, `rate_limited` ack'i de canlı, eşzamanlı çağrılar tek ping, kopuk soket yeniden bağlanır, kasıtlı çıkış zorla yenileme tetiklemez, yaşam döngüsü bağları (visibilitychange / online / pageshow, arka plana geçince ping YOK); D) `ClientWorld._applyDiplomacy` (hayalet ittifak / hain / teklif silinir, boş liste hepsini temizler, süresi dolan müttefik sayılmaz, bozuk girişler süzülür, alan yoksa dokunulmaz); E) Vite eklentisi (üretimde TestProviders → stub; geliştirmede dokunmaz; `--mode` karışımları kapalı), **gerçek esbuild paketlemesi** (üretim paketinde `vantage-testui-style`, `vantage-test-banner`, `vantage_test_identity_v1`, `vt-overlay` ve "TEST ÖDEMESİ / GİRİŞİ / REKLAMI / BANNER" metinleri YOK; geliştirme paketinde VAR), `verifyBuild` (temiz / kirli / boş / eksik dist, her işaret tek başına, CLI çıkış kodu, atlama değişkeni), `package.json` `build` komutu, dosya kuralları (`TestUI.js`'i yalnızca `TestProviders.js` içe aktarır).
- Mutasyonlar (48 bozma: istemci 25, sunucu 23): hepsi yakalandı; 2 tanesi ilk turda kaçtı (verifyBuild işaret listesi, süresi dolmuş hain damgası) ve test eklendi; 3 bozma (`server.js` kapıları) `AccountStore`'un bağımsız ikinci kilidi yüzünden düşmüyor: bu bilinçli yedek katman.

### Elle deneme listesi (sizin tarafınızda; Render ve telefon)
- [ ] **Render Logs (açılış):** `[ortam] ÜRETİM: test satın alma KAPALI ...` satırı var mı? `[ortam] GELİŞTİRME` görüyorsanız `NODE_ENV=production` eksik. `ALLOW_...` değişkenlerini sildiniz: `[GÜVENLİK] ... YOK SAYILDI` satırı OLMAMALI (varsa değişken hâlâ tanımlı).
- [ ] **Render Logs (derleme):** `[verifyBuild] TAMAM: N dosya tarandı, test arayüzü kalıntısı yok.` Yerine `BAŞARISIZ` görürseniz dağıtım durur; satırları bana gönderin.
- [ ] **Canlı sitede sahte pencere yok:** Mağaza'da herhangi bir paket / teklif / Destekçi Paketi'ne dokunun: "Satın Al / İptal" penceresi ÇIKMAMALI, "Satın alma bu sürümde etkin değil." uyarısı çıkmalı. Ayarlar > HESABI BAĞLA ve Reklam İzle için aynı: sahte pencere yok, "etkin değil" uyarısı. Ana menüde sahte "TEST BANNER REKLAM" şeridi YOK.
- [ ] **Bedava Jeton denemesi:** tarayıcı konsolundan ya da başka bir istemciyle `account:claim` (`kind:'iap'`) gönderen biri `purchases_disabled` almalı (Jeton artmaz). `account:link` isteği `auth_disabled` almalı.
- [ ] **Geliştirme (Codespaces, `npm run dev:all`):** sahte ödeme / giriş / reklam pencereleri ESKİSİ GİBİ çıkıyor mu, Jeton yükleniyor mu? (Çıkmıyorsa sunucuyu `NODE_ENV` ve `RENDER` tanımsız başlattığınızdan emin olun.)
- [ ] **Zombi soket (telefon, en önemli):** oyundayken uygulamayı 30-60 sn arka plana atın (ya da bir arama gelsin, ya da uçak modunu açıp kapatın), geri dönün: harita donmuş KALMAMALI; en geç ~2-3 sn içinde "yeniden bağlanıyor" görünüp maça dönmeli ve harita güncellenmeli. Menüde / lobide aynısını deneyin. Wi-Fi'dan mobil veriye geçerken de deneyin.
- [ ] **İttifak desync:** iki cihazla maç: A ve B ittifak kurar; B'nin interneti kapatılır (uçak modu, 10 sn); bu sırada A ittifakı BOZAR (ya da B kapalıyken süre dolar); B interneti açar. B'de HAİN damgası / müttefik rozeti doğru mu, eski "İTTİFAK" etiketi KALMADI mı? Tersini de deneyin (B kopukken A teklif etsin, B dönünce teklif penceresi çıksın mı?).



## Revizyon 41 (kare paketi, ev rezervi, cephe yakalama, çıkarma, plaka, savaş gemisi İNŞA menüsünde, hız eğrisi)

Gerçek cihazda denenecekler:
- [ ] Eğitim: lobiye girip çıkmak hakkı harcamaz; maç başlayınca bir deneme sayılır (hesap menüsünden kalan deneme).
- [ ] Genişleme düğmeleri **25 / 60 / 120 / 200 / 320 KARE** yazar; boş toprağa çift dokununca asker sayısından bağımsız aynı kadar karo alınır (küçük ve büyük orduyla dene). Artan asker eve döner.
- [ ] Rakibe "SALDIR": evdeki askerin %75'i çıkar, %25'i evde kalır; art arda 5-6 kez dokunsan da evdeki asker ilk ayrılan %25'in altına inmez.
- [ ] Rakibe ortak sınırın biraz uzağına / kendi toprağına tıkla: saldırı yine en yakın sınırdan başlar. Kara sınırı yoksa ve limanın varsa otomatik çıkarma olur.
- [ ] Çıkarma: başka kıyıya (sahipsiz ya da rakip) iç bölgeden de tıkla; "deniz yolu yok" uyarısı limanın erişebildiği kıyılarda çıkmaz. Sahipsiz kıyıda paket kadar karo alınır.
- [ ] Mağazada hızlıca kaydır / eylemsizlikle bırak: takılma yok, önizlemeler kaydırma bitince canlanır.
- [ ] İsim plakası: büyük topraklarda kutusuz, kalın konturlu net yazı; küçük / süslü topraklarda pahlı şerit; yakınlaştırıp uzaklaştırınca okunur kalır (en küçük 12 px), yazı hep kendi topraklarının üstünde.
- [ ] İNŞA menüsünde 7. kart SAVAŞ GEMİSİ: sürükle, limanın ~8 karo yakınındaki denize bırak (yeşil = geçerli, kırmızı = sebep yazar); aynı limana ikinci gemi konmaz.
- [ ] Hız: 5.000 askerle fetih belirgin yavaş, 50.000 askerle belirgin hızlı, 150.000 askerle çok daha hızlı DEĞİL (yumuşak tavan).

Otomatik testler: sunucu `t46` (eğitim sayımı), `t48` (hız / paket), `t79` (ev rezervi, cephe yakalama, %75, istasyon); istemci `t4`, `t58`, `t65`.


## Revizyon 42 (2.5D askeri bina görselleri)

Gerçek cihazda denenecekler (görsel değerlendirme):
- [ ] Yakınlaşınca (zoom 3-6) her bina hacimli görünür: ön + yan + üst yüz, gölge SAĞ-ALT köşede; renkler mat zeytin / haki / çelik / pas (parlak neon yok).
- [ ] **Fabrika:** iki yüksek kırmızı-beyaz baca, tepede uyarı ışığı, duman; metal çatı; kamuflaj ağı; tel çit.
- [ ] **Liman:** iskele, gemi ve konteynerler, vinç kolu ve çapraz halatlar, depo.
- [ ] **Şehir:** farklı yükseklikte bitişik bloklar, yanan pencereler, çatıda bayrak (kendi renginde) ve radar.
- [ ] **Savunma Karakolu:** kum torbası halkası, makineli tüfek yuvası, gözetleme kulesi, tel çit.
- [ ] **SAM:** yukarı açılı füze rampaları, radar anteni, çit.
- [ ] **Füze Silosu:** açık silo kapağı ve içindeki füze, beton platform, korkuluk, köşelerde kırmızı / turuncu ışıklar.
- [ ] Rakibin binaları da aynı görselde; altlıktaki renkli çerçeve sahibini gösterir.
- [ ] Kaydırma / zoom sırasında takılma yok (görseller sabit dokudur); çok sayıda binada FPS düşmez.
- [ ] Uzaklaşınca (bölge seviyesi) bina görselleri gizlenir; inşaat halindeki bina iskele olarak kalır, bitince görsel gelir; yıkılınca görsel kaybolur.
- [ ] Sürükle-bırak hayaleti ve inşa kartlarında düz ikon kalması beklenen davranıştır.

Otomatik testler: istemci `t80` (BuildingArt saf çizim, palet, doku önbelleği, havuz, LOD), `t31` (palet sınırı BuildingArt'ı da tarar).


## Revizyon 43 (Fabrika–Şehir yolları, kamyon konvoyu)

Gerçek cihazda / maçta denenecekler:
- [ ] Bir Fabrika ve ona 5–32 karo uzakta bir Şehir kur (ikisi de BİTMİŞ olmalı): en geç ~6 sn içinde aralarında asfalt bir **yol** belirir; kendi yolunun orta çizgisi kendi renginde, rakibinki sönük sarıdır.
- [ ] Birkaç sn sonra Fabrikadan çıkan küçük **kamyon** yol boyunca Şehre gider; varınca "+N altın" yazısı ve (12 sn'de bir) "Konvoy: +N altın" bildirimi çıkar; altın sayacı artar.
- [ ] Bir Fabrikanın etrafına 3 Şehir kur: 3 yol açılır; dakikalık gelir göstergesi artar ama Fabrika gelirinin en çok %25'i kadar (12K Fabrika için en çok ~+3K/dk). 4. Şehir yeni yol açmaz.
- [ ] Rakibin Şehrine yakın bir Fabrika kur (savaşta DEĞİLSEN): yol rakip Şehre de uzanır; teslimatta yükün %70'i sana, %30'u rakibe gider (rakip de kazanır).
- [ ] O rakiple SAVAŞA gir (saldır): aranızdaki yol kapanır. Yoldaki kamyonun, savaştığın birinin toprağına girerse "Konvoyun yağmalandı" uyarısı gelir. Tersini yap: rakibin yolunun bir karosunu ele geçir, kamyonu yağmalarsan "Düşman konvoyu yağmalandı: +N altın".
- [ ] Hedef Şehri yık / kaybet: yük yanar, yol kalkar. Kaynak Fabrikayı kaybet: o Fabrikanın kamyonları kaybolur.
- [ ] Uzaklaşınca (bölge seviyesi) yollar ve kamyonlar gizlenir; yakınlaşınca yollar geri gelir.
- [ ] Kalabalık odada (çok bina) kaydırma / zoom akıcı kalır.

Otomatik testler: sunucu `t80` (RoadPath, Convoy), istemci `t81` (yol listesi, olaylar, çizim, kamyon).

## Revizyon 44 (bina görselleri, savaş gemisi devriyesi, fetihte bina devri, sonuna kadar saldırı, gemi modelleri, tıklama, 380x150 harita)

Gerçek cihazda / maçta denenecekler:
- [ ] İNŞA menüsündeki kart görselleri, yerleştirirken sürüklediğin hayalet ve haritadaki bitmiş bina AYNI 2.5D çizimdir; inşaat halindeki bina soluk başlar, ilerledikçe belirginleşir, üstünde iskele çizgileri + ilerleme çubuğu vardır.
- [ ] Liman kur, SAVAŞ GEMİSİ (60K) al: gemi durmaz, gümrük çemberi içinde yavaşça devriye atar (kıyıya yakın limanda daha küçük halka). Zoom yakın / uzak: gemi ekranda hemen hemen aynı boyda kalır.
- [ ] Ticaret gemisi ve çıkarma gemisi artık ok değil, gövdeli / yelkenli / konteynerli model; yön değiştirince aynalanır; skin kuşanınca renkleri değişir.
- [ ] Bir rakip şehri (limanı, fabrikası olan) ele geçir: binalar yıkılmaz, sana geçer ("Bina ele geçirildi" bildirimi); liman + savaş gemisi de sana geçer. Rakibin inşaat halindeki binası kaybolur.
- [ ] Rakibe saldır: hedef alınınca durmaz, asker bitene ya da bağlı toprak bitene kadar devam eder.
- [ ] Zafer: haritanın %60'ı fethedilince maç biter (HUD'daki "%x / %60"); süre sınırı aynıdır.
- [ ] 60 kişilik / dolu lobide: başlangıç noktaları arası açıktır (iç içe doğmuyorsun), kaydırma / zoom akıcı, harita dokuları yüklenirken takılma yok; eski telefonda bellek sorunu yok.
- [ ] TIKLAMA: Giriş, Lobi, Menü, Mağaza, oyun içi HUD düğmelerine parmağın ucuyla / kenarına dokun; adres çubuğu açılıp kapandıktan, ekranı döndürdükten, uygulamadan çıkıp dönünce de dokunduğun yere basıyor mu? Hızlı art arda dokunuşta düğme yerinden kayıyor mu? Sorun sürerse cihaz modeli + ekranı bildir.

Otomatik testler: sunucu `t81` (bina devri, saldırı sonu, gemi devri, %60), istemci `t82` (ShipArt, devriye, basış geri yükleme, tuval sınırı), güncellenen `t53` / `t70` / `t72` ve 380x150 haritaya uyarlanan testler.

## Revizyon 45 (spawn, rota çizgisi, gemi müdahalesi, profil kartı, ekonomi / bomba, terimler, DERECELİ, filo kozmetikleri)

**Sunucu:** `bash /tmp/run_s1_all.sh` (ortam: `VANTAGE_TUTORIAL=0 VANTAGE_PROTECT=0 VANTAGE_BUILD_SCALE=0`). Yeni paketler: `t82` (savaş gemisi müdahalesi / yakalama / bekleme süresi), `t83` (yığın çarpanı, kamyon / liman geliri), `t84` (bomba fiyatları, YÖRÜNGE, SAM). Güncellenenler: `t11`, `t13`, `t42`, `t65` (16 kozmetik slotu, FİLO etiketi), `t68`.
**İstemci:** `bash /tmp/runall.sh c1` (53 paket, ~4510 kontrol). Güncellenenler: `t9` / `t25` / `t45` / `t47` / `t66` / `t68` mağaza-envanter yeniden düzenine göre (9 sekme grubu, JETON sonda, alt başlık yok, GEMİ sekmesi); `t50` 568x320'de mağaza sekmelerinin taşmadığını denetler.
**Elle kontrol listesi:** profil kartı kalem simgesi; TEPKİ balonu; İNŞA hayaleti elips; rota çizgileri; savaş gemisi müdahalesi animasyonu; DERECELİ lig yolu; CEPHANELİK > GEMİ sekmesinde kuşanma slotu; mağaza HARİTA grubu alt sekmeleri (DEVRİYE / KARGO / ÇIKARMA / FİLO).
**Mutasyon:** `/tmp/mut.sh` ile müdahale kaybı oranı, bomba fiyatı, slot eşlemesi mutasyonları yakalanmalı.

## Revizyon 46 (eğitimin son hali, bağlamsal ipuçları, kalıcı rehber, okunurluk)

**İstemci:** `bash /tmp/runall.sh c1` (54 paket, ~4606 kontrol). `t28` eğitim akışı: TUR (3 kart, ANLADIM / BAŞLA) -> 4 çekirdek görev -> EK GÖREV TEPKİ (GEÇ) -> Komutan Brifingi (`hud.guideOpen`, 7 sayfa) -> kapanınca "Eğitim bitti"; ATLA turda sunucuya bildirir, GEÇ ek görevde bildirmez. `t54` (inşa iskelesi), `t62` (giriş ekranı rehberi 7 sayfa), `t65` / `t69` (Ayarlar > OYNANIŞ > NASIL OYNANIR) güncellendi. Yeni `t83`: rehber metnindeki sayıların config ile birebir eşleşmesi (kayma koruması), tüm sayfaların 13 puntoda sığması, 9 bağlamsal ipucunun tek seferliği / eğitimde bekleme / kuyruk sınırı / elenme, MENÜ > REHBER, tur kartı 1 sınır birleşimi, 5 ekranda eğitim kutusu ve ipucu şeridi yerleşimi.
**Sunucu:** değişiklik yok (`t46`, `t47` aynı).
**Elle kontrol listesi:** (1) yeni hesapla ilk normal maç: tur çerçeveleri doğru yerde mi (üst çubuk, KARE PAKETİ, ÜSSÜM); (2) görev kutusu 568x320'de haritayı fazla kapatıyor mu; (3) bir limanı bitirince LİMAN HAZIR şeridi bir kez çıkıyor mu, ikinci limanda çıkmıyor mu; (4) MENÜ > REHBER açıkken harita dokunuşları engelleniyor mu; (5) rehber sayfalarında yazı küçülmüyor mu (7. sayfa dahil); (6) Ayarlar > OYNANIŞ'ta NASIL OYNANIR en üstte mi.
**Mutasyon:** `/tmp/mut.sh c1 t83|t28 ...` ile brifing kapanış koşulu, ipucu tek seferliği, eğitimde bekleme, kuyruk sınırı, `attacked` koşulu, `blocksMap`, kutu genişliği, GEÇ davranışı, %60 metni, tur son kartı mutasyonları yakalanmalı.

## Revizyon 47 (ticaret yalnızca diğer oyuncuların limanlarına, eğitim bitiş kartı)

**Sunucu:** `VANTAGE_TUTORIAL=0 VANTAGE_PROTECT=0 VANTAGE_BUILD_SCALE=0` ile tüm paketler (`/tmp/run_s1_all.sh`); `t68` kendi limanına ticaret olmadığını, tek limanlı oyuncuda geminin çıkmadığını ve varış limanı bize geçince yükün yandığını doğrular. **İstemci:** `bash /tmp/runall.sh c1` (54 paket, 4621 kontrol); `t28` eğitim bitiş kartı: iki düğme (GERÇEK MAÇA GİR / ANA MENÜ), "KAL" yok, 60 sn geri sayım, süre dolunca menü, GERÇEK MAÇA GİR casual lobiye girer, ATLA karta düşer.
**Dikkat:** sunucu paketlerini ortam değişkenleri olmadan (`runall.sh s1`) koşmayın; yeni hesap eğitim odasına düşer ve t2 / t12 / t17 gibi paketler yanlış düşer.
**Elle kontrol listesi:** (1) yeni hesapla eğitimi bitir: kart açılıyor mu, iki düğme küçük ekranda sığıyor mu; (2) GERÇEK MAÇA GİR lobiye düşürüyor mu; (3) kartı 60 sn beklet: ana menüye dönüyor mu; (4) ATLA kartı açıyor mu; (5) ticaret gemileri yalnızca başkasının limanına gidiyor mu, tek başına liman kurunca gemi çıkmıyor mu.
**Mutasyon:** `/tmp/mut.sh c1 t28 ...` (geri sayım, düğme bağlantıları, ATLA, `active`, config, `blocksMap`), `/tmp/mut68s.sh` (kendi liman atlama, yük yakma).

## Revizyon 48 (Capacitor 8, geri tuşu, bot isimleri, Kurtarma Kodu)

**Sunucu** (`VANTAGE_TUTORIAL=0 VANTAGE_PROTECT=0 VANTAGE_BUILD_SCALE=0`, `/tmp/run_s1_all.sh`; yeni paketler `EXTRA="t85 t86"`):
- `t85`: bot isimleri. Havuz >= 100, soyad / rütbe tekrarsız, 16 karakter sınırı, 59 bot = 59 farklı isim, rütbeler karışık, insan adı (büyük / küçük harf, Türkçe i-ı) bota verilmez (sabit rastgelelikle zorlanır: `srv._fillWithAI`), eğitim odasında 3 bot, normal maçta 59 bot, yedek numaralama.
- `t86`: Kurtarma Kodu. Alfabe / uzunluk, yalnızca özet saklanır, cüzdanda yalnızca `recoverySet`, esnek giriş (tire / boşluk / küçük harf), yanlış / bozuk / dev girdi, yeniden üretimde eski kod ölür, 2000 kodda dağılım, yeni cihaz anahtarı + anahtar sınırı, pristine / `has_progress` kuralı, silme ve birleştirmede indeks temizliği, üretimde (sağlayıcı kapalı) çalışır, kalıcılık (diske hemen, yeniden başlatmada geçerli, bozuk / çift kayıt atılır, yazma hatasında eski kod korunur), olaylar (hesapsız soket, B cihazı, yanlış kod, hız sınırı 6 / dk, IP engeli 30 hata, farklı IP etkilenmez, hesap silinince kod ölür).

**İstemci** (`/tmp/runall.sh c1`):
- `t84`: `HUD.handleBack` katman sırası (rehber, onay, ses paneli, MENÜ, yer seçme, inşa / bomba menüsü, hedefleme, eğitim kartı, ELENDİN), maçta uygulamanın kapanmaması, lobi / maç sonu, `decideBack` (menü / giriş çıkış, alt ekranlar menüye, meşgul / geçiş yutulur, bilinmeyen sahne), Android dışında kurulum yok, `main.js` bağlantısı.
- `t85`: `normalizeRecoveryInput`, `AuthService.createRecoveryCode / recoverWithCode` (biçim hatası istek atmaz, yeni anahtar saklanır, sağlayıcısız çalışır, busy), giriş ekranı KURTARMA KODU İLE GİR (6 çözünürlükte yerleşim, çakışma yok, uyarı yazısı aşağıda, `prompt` iptali / yanlış biçim / yanlış kod / başarı), Ayarlar > Hesap satırı (ilk kod, tek seferlik gösterim, yeniden üretim uyarısı, hata), çıkış uyarısı (koda göre), cüzdan `recoverySet`.
- `t62` (mevcut): `AUTH_WARNING` birebir cümlesi hâlâ değişmedi.

**Elle kontrol listesi (gerçek cihaz):** (1) Android: maçta geri -> AYRIL onayı, geri -> DEVAM ET; menüde geri -> uygulama kapanır; Ayarlar'da geri -> menü; (2) `prompt` kutusu kod girişinde açılıyor mu, klavye ile yapıştırma çalışıyor mu; (3) Ayarlar > Hesap > KOD ÜRET: kod tek seferlik pencerede görünüyor mu; (4) ikinci cihazda / yeniden kurulumda KURTARMA KODU İLE GİR hesabı getiriyor mu; (5) 568x320 ekranda giriş ekranı düğmeleri sığıyor mu; (6) Capacitor 8: `npm install`, `npx cap migrate`, `npx cap sync`, Android Studio derlemesi, çentikli cihazda güvenli alan.
**Mutasyon:** `/tmp/mut48.sh <s1|c1> <test> <dosya> <eski> <yeni>` (pristine kuralı, hız sınırı, IP sayacı, indeks temizliği, katman sırası, Android filtresi, normalizasyon, yerleşim, uyarı metni).

**Eğitim zorunlu (R48):** sunucu `t46` (F: `tutorial:skip` reddi; H: `maxAttempts` güvenlik vanası), `t47`; istemci `t28` (ATLA yok, GEÇ yalnızca ek görevde). Elle: yeni hesapla gir, eğitimde ATLA / GEÇ görünmemeli; eğitimden çıkıp tekrar girince yine eğitim gelmeli.
**İNŞA menüsü altını (R48):** istemci `t84` A2. Elle: İNŞA'ya bas, başlığın yanında ALTIN görünmeli ve bina kurdukça / gelir aktıkça değişmeli.

## Revizyon 49 (Görsel Devrim, Kutzhy Games kimliği)

> R50 notu: `t86` R50'de yeniden yazıldı (aşağıda Revizyon 50); bu bölümdeki ölçek / ışık süpürmesi / vitrin / parallax kontrolleri artık tersine sınanıyor.

**İstemci** (`bash /tmp/runall.sh c1`; sunucu testleri değişmedi, tam `/tmp/run_s1_all.sh` yine koşulur):
- `t86`: Kutzhy logosu (yalnızca düz Graphics çağrıları, görsel dosyası yok, alfa çarpanı, `clipHalfPlane`, ışık bandı kalkan içinde), `'studio'` / `'click'` sesleri (katman sayısı, hız sınırı), açılış sahnesi (ses, ~2 sn bekleme, 600 ms atlama koruması, çift başlatma yok, zamanlayıcı yedeği, geri tuşu: açılışta `none`, çıkışta `busy`, hareket azaltma / kalite süreleri, 568x320 sığma), metalik tuş (parlaklık yalnızca kalkıkken, fırça çizgileri, vida koşulu, kontrast >= 4.5:1 her dolgu için), basma ölçeği (%7 küçülme, tuş ölçeklenmez, birikmez, `fit()` ezilmez), radar katmanı (saf işlevler, 15 fps sınırı, 8 dilim, parallax, durağan mod, silüet koşulu, yok etme), bina animasyonları (kalite tablosu, görünür seçim, duman / pencere mantığı, aralık sınırı, hareket azaltma, doku / nesne YOK, GameScene bağlantısı), vitrin camı / prestij parıltısı, 9 madalya, menü çerçevesi (hiçbir düğmeyi taşımaz), giriş ekranında düzen DEĞİŞMEDİ (düğme ölçüleri katmanlı / katmansız aynı), katman temizliği.
- `t62` (güncellendi): ana dosyada ilk sahne `SplashScene`, ikincisi `AuthScene`.
- Elle (gerçek telefon, hiç denenmedi): uygulamayı soğuk aç: Kutzhy Games logosu belirmeli, ışık süpürmeli, ses duyulmalı (ilk dokunuştan önce sessiz olabilir), ~3 sn sonra giriş ekranı (hesap bağlıysa menü). Giriş ekranında radar yavaşça dönmeli, parmakla çok hafif kaymalı; düğmeler metalik, basınca yazı hafifçe küçülüp dönmeli. Haritada fabrika bacasından duman, liman suyunda parıltı, şehirde pencere ışıkları görünmeli; "Hareketi azalt" açıkken hepsi durmalı. Mağazada kartların üstünde soluk cam yansıması, prestij kartlarda geçen ışık; DERECELİ ekranında madalya rozetleri; menüde HIZLI MAÇ çevresinde altın nabız çerçeve. Performans: Yüksek kalitede büyük bir şehir / fabrika kümesine yakınlaşıp kare hızına bak; takılırsa Orta kaliteye geçince animasyon azalmalı, Düşükte kapanmalı.

## Revizyon 50 (Ciddi Askeri Tema restore)

**İstemci** (`bash /tmp/runall.sh c1`: 57 paket; sunucu değişmedi, `/tmp/run_s1_all.sh` yine koşulur):
- `t86` (R50'de baştan yazıldı, 153 kontrol): mat logo (yalnızca düz Graphics, palet dışı renk yok, glow / sweep / altın YOK, tüm tonlar koyu), ses (`studio` 3-6 alçak ton, `click` 2 ton + 1 gürültü, 1 kHz üstü ton yok), açılış (tek sayaç, glow / sweep / slogan nesnesi yok, ~2 sn kalış, atlama koruması, tek geçiş, geri tuşu, süre ölçekleri), mat tuş (beyaz bant / çizgi yok, kalkıkken kum lekesi, basılıyken düz, deterministik, vida koşulu, kontrast >= 4.5:1), ÖLÇEKSİZ basma (`setScale` hiç çağrılmaz, `PRESS_SCALE` yok, onUpdate yok, 2 px gömülme + 130 ms dönüş, tekrar basış güvenli, kaynakta back / bounce / elastic yok), sönük radar (14 sn tur, parallax / işaretçi dinleyicisi yok, katmanlar hiç kımıldamaz, alfa <= 0.4, mavi ton yok), bina animasyonları (140 ms yenileme, 7 sn duman, alfa <= 0.16, pencere değişimi seyrek, beyaz / parlak renk yok, hâle yok, lamba 4 sn, karartma tonu, pişirilmiş pencere 0.62), `Vitrin.js` silinmiş / StoreScene'de iz yok, madalya metalleri (9 ayrı, parlak / altın yok, doygunluk < 0.6, kenetleme, etiket kontrastı >= 4.5:1, üç ekran eşlemeyi kullanıyor, `config.js` değişmedi), menü çerçevesi (nabız / altın yok, sabit alfa 0.75), giriş ekranında düzen DEĞİŞMEDİ.
- Mutasyonlar (hepsi yakalanmalı): basma tween'ine ölçek ekle, tuşa beyaz bant ekle, menü çerçevesine sin nabzı ekle, duman rengini açık yap, duman süresini 3400 ms yap, Orgeneral madalyasını 0xffd700 yap, logo pas rengini altın yap, radar turunu 7 sn yap, tık sesine 2650 Hz ekle, Ranked'de `lg.color` geri koy.
- Elle (gerçek telefon, hiç denenmedi): menü ve tüm ekranlarda tuşlar basınca yalnızca 2 px içe gömülüp dönmeli (büyüme / küçülme yok); HIZLI MAÇ çevresinde sönük, kıpırdamayan haki çerçeve; Ranked / Menü / Profil'de lig madalyaları mat metal (kurşun -> çelik -> bronz tonları), parlak sarı / turuncu yok; haritada fabrika dumanı ağır ve soluk, şehir pencereleri seyrek yanıp sönmeli, limanda parıltı olmamalı; mağazada kartlarda cam yansıması olmamalı; açılışta logo sade belirmeli, ağır metal "tok" sesi.

## Revizyon 51 (görsel denetim rötuşları)

**İstemci** (`bash /tmp/runall.sh c1`: 57 paket; sunucu değişmedi, `/tmp/run_s1_all.sh` yine koşulur):
- `t86` (181 kontrol, R51 ile genişledi): bina efektleri (duman alfa <= 0.28 / tepe >= 0.22 ve yarıçap 3.6-10.8, `WORLD_MIN` tabanları, size-2 fabrikada her daire >= 0.8 dünya pikseli, lamba alfa 0.35-0.7 ve yarıçap >= 1, yanan pencere alfa 0.7), basma (3 px, basılı tut, 30 ms dokunuşta 60 ms'lik kalan süre = toplam 90 ms, `pointerout` / `pointerupoutside` bırakır, 2 sn emniyet, bırakma sonrası artçı olay etkisiz, yeniden basış birikmez, ölçek çağrısı yok), HIZLI MAÇ (zeytin dolgu, etiket >= 4.5:1, çerçeve / parantez rengi panele ve arka plana >= 3:1, çizilen çerçeve 2 px + 3 px), `fs()` tabanı 11 px, intro 150-250 Hz gövde (>= 2 ton, gain >= 0.25; 5 osilatör), prestij (beyaz renk ve `lineBetween` yok, 3-4 sn döngü, dış alfa <= 0.12, iç 0.5-0.75, döngü 3.5 sn'de kapanır, sakin modda sabit, önizleme penceresi aynı nefesi kullanır).
- `t30`, `t82` (güncellendi): basma testleri 3 px ve 2 sn emniyet sayacı ile.
- Mutasyonlar (hepsi yakalanmalı): duman yarıçapını yarıya indir, `WORLD_MIN.lamp` 0.3, lamba alfasını 0.06 yap, pencere alfasını 0.55 yap, HIZLI MAÇ'ı eski mavi dolguya çevir, çerçeveyi 1 px greenDeep yap, `PRESS_DY` 2, 90 ms asgari kuralını kaldır, yalnızca `pointerup` dinle, `MIN_TEXT_PX` 9, intro gövde gain'ini 0.05 yap, prestij karta beyaz parantez ekle, `PRESTIGE_BREATH_S` 1.8.
- Elle (gerçek telefon, hiç denenmedi): haritada fabrika dumanı ve çatı lambaları normal zoomda seçilmeli (parlamadan); tuşa basıp tutunca gömülü kalmalı, parmak kalkınca çıkmalı, parmağı dışarı kaydırınca da çıkmalı; HIZLI MAÇ zeytin + net haki çerçeve; küçük etiketler (rozetler, KADEME) okunmalı; intro vuruşu telefon hoparlöründe tok duyulmalı; mağazada prestij kartlarda beyaz parantez olmamalı, çerçeve yavaşça "nefes" almalı.

## Revizyon 52 (Güç modu / Akıllı Pil Tasarrufu)

- Ayarlar > Performans > GÜÇ MODU: DENGELİ iken kalite/FPS satırları serbest; PİL TASARRUFU seçilince kalite DÜŞÜK, FPS 30 olarak kilitlenir (soluk), müzik susar, binalar animasyonsuz olur; sadece buton sesi, füze uyarısı ve alarm duyulur.
- DENGELİ'ye dönünce önceki kalite/FPS seçimi otomatik geri gelmeli (kayıtlı değer hiç değişmez).
- YÜKSEK PERFORMANS: kalite YÜKSEK, FPS en az 60. Cihaz ısınırsa ısı koruması yine kademe düşürebilir.
- Telefonda kontrol: pil tasarrufunda müzik kapanıyor mu, bina dumanı duruyor mu, mod geçişinde ses seviyesi çubukları aynı mı.


## Revizyon 53 (Eğitim, ad değiştirme, hızlı eğitim)
- İstemci: `t88` (8 ek bölüm), `t89` (Dereceli sekmesi), `t91` (NameEditor, Profil, eğitim bitti bayrağı, giriş etiketi), `t53` (iskele artık siyah değil).
- Sunucu (`VANTAGE_TUTORIAL=0 VANTAGE_PROTECT=0 VANTAGE_BUILD_SCALE=0` ile; `t85 t86 t90 t92` için `EXTRA` ekle): `t90` (tutorialDone onarımı), `t92` (hızlandırma yalnızca eğitim odasında: speedScale / timeScale, normal oda 1).
- `t49` hızlandırma ile birlikte gerçek süreyle (BUILD_SCALE ayarsız) çalışır.
- `t93` (istemci): SAM / Karakol koruma alanı (yerleştirme + seçim + kart yazısı). `t88` artık eğitimde inşa kilidi OLMADIĞINI doğrular; `t92` ayrıca eğitim altın tabanını doğrular.
- `t94` (sunucu): kademeli genişleme altını (kademeler, altın/asker oranı, paket planı = sunucunun verdiği altın, düşman altını aynı, aşırı genişlemenin yoğunluk çöküşü). `t48` / `t49` bu kurala göre güncellendi.
- `t86` açılış bölümü yeni altıgen mühür logosuna göre güncellendi (iki tonlu palet, altıgen + 3 parçalı K, ortalı, yazısız açılış).
- `t95` (istemci): Canlı Cephe (planlayıcı, katman, kalite sınırı), bina devir efekti, kalıcı yanık izi (harita + boyacı + dünya + sahne).
- `t95` (sunucu): kalıcı iz — bomba/harabe, budamadan sağ çıkma, oda yedeği JSON turu, eski yedek uyumu.
- `t86` (istemci) R55: Mühür Basılır akışı, tek vuruş ses, 0,5 sn atlama + ses fade'i, akıllı süre (2,6 / 1,3 sn), Hareketi azalt = sarsıntısız statik fade-in.
- `t96` (istemci) R55: `AudioManager.fadeOutSfx` ve logo parçaları (altıgen / K).

- `t97` (istemci) R56: yükleme ipuçları/ilerleme, LoadingScene, AuthModals (5+5 blok, KOPYALA 2 sn), misafir uyarısı (bir kez, Menü + Mağaza), `beginLink`/`completeLink`.
- R56'da güncellenen eski testler: `t62` (AuthScene/Ayarlar), `t85` (kurtarma modalı), `t86` (3 düğme, silüet yok), `t91` (MİSAFİR OYNA).

- `t98` (istemci) R57: brifing 5 sn, kilitli düğmeler, çerçeve + balon (ok yok), bitiş kartı ve 60 sn nabız, ATLA onayı ve ödül kaybı, FETHEDİLDİ, Eğitimi Tekrarla, ipucu balonu (4 sn, nesnenin üstü, dokununca kapanır), küçük ekran yerleşimi. `t28` ve `t88` eski akış testleri kaldırıldı.
- R57'de güncellenen eski testler: `t54`, `t83` (istemci); `t46`, `t47` (sunucu: ödül, Atla, pasif ve zayıf bot, tekrar eğitimi).

- `t99` (istemci) R58: yerleşim (5 ekran boyutu), statik arka plan, kart ve kalem, bedel satırı, üst bar ve "+", bildirim kareleri (9+), seviye atlama (ilk açılış, erteleme, tekrar yok), geri tuşu (2 sn), banner yok.
- R58'de güncellenen eski testler: `t5` (perde geçişi), `t9`, `t37`, `t41`, `t43`, `t62`, `t69`, `t73`, `t86`, `t91` (yeni düzen ve bedel satırı).

- `t100` (istemci) R59: üst bar iki grup, Asker çubuğu ve renk, altın geliri, Jeton "+", Fetih halkası / çentik, skor tablosu ilk 5 / 10 ve yapışkan satır, 3 % düğmesi, kare BOMBA / İNŞA.
- R59'da güncellenen eski testler: `t4` (% düğmesi), `t19` (sıralama kutusu), `t56` (yerleşim matrisi), `t98` (eğitim % düğmeleri).

## Revizyon 60 testleri
- t101.mjs (yeni): GERİ ÇEK çift dokunuş, TEPKİ boyutu, bina/bomba kartı "-N eksik", çubuklar, KAL/AYRIL, animasyon. t4, t45, t56 beklentileri güncellendi. İstemci: 67 süit, 5647 kontrol, 0 hata.

## Revizyon 61 testleri
- t102.mjs (yeni): TEPKİ dikey liste, FÜZE GELİYOR 2 Hz / geri sayım / titreşim, KORUMA KALKTI, BAĞLANDI + karartma. t4, t5, t45, t53, t56 beklentileri güncellendi. İstemci: 68 süit, 5681 kontrol, 0 hata.

## Revizyon 62 testleri
- t103.mjs (yeni): Sarsıntı Şiddeti ayarı, asker sayısı akışı, genişleme dalgası + toz, damga sesi, yüzen yazı, atış / iz / uyarı sayacı / patlama, bomba tipine göre sarsıntı. t4, t65, t98, t100 beklentileri güncellendi. İstemci: 69 süit, 5720 kontrol, 0 hata.

## Revizyon 63 testleri
- t104.mjs (yeni): krater, SAM halkası, bina devri sesi, çöküş, cephe hızı / nokta, kamyon / gemi eğim + iz, gemi batışı, zafer / yenilgi sesi ve görseli, ittifak sınırı, [HAİN] damgası. t70 ve t95 beklentileri güncellendi. İstemci: 70 süit, 5767 kontrol, 0 hata.

## Revizyon 64 testleri
- t105.mjs (yeni): EconomyFx saf kurallar (shortNum, coinCount, GainMerger), yazı / harcama / tık / sallanma / para uçuşu / banner / madalya / sandık, Effects (coinPuff, sealRing, buildDone, 700 ms yazı), GameScene bağlantıları (konvoy birleştirme, gümrük, inşa, kabile), ClientWorld olayları, HUD harcama ve yetersiz kaynak, yeni sesler, Stamp (250 ms vuruş, makbuz, Hareketi azalt), kaynak taramaları.
- Güncellenenler: t16 (günlük sandık), t25 (mühür sesi, reklam toastı), t54 (800 ms birleştirme), t86 (runtime içe aktarımı), t103 (yüzen yazı 700 ms). İstemci: 71 süit, ~5870 kontrol, 0 hata.

## Revizyon 65 testleri
- Sekme şeridini sürükle: sekme değişmez; JETON sağda sabit kalır.
- Karta dokun: alt sayfa açılır; gemi/çerçevede yana kaydır: YAN, 3/4, ÖN.
- 60 Jetonluk ürün tek dokunuşla alınır; 120 ve üstü onay sorar.
- Ayarlardan Hareketi azalt: ultra set çerçeveleri sabit.

## Revizyon 66 testleri
- Bir ürün satın al: kuşanılmaz, bildirimde "KUŞAN'a bas" yazar, ~1 sn sonra sayfa KUŞAN düğmesiyle açılır; eski kuşanılan ürün yerinde kalır.
- JETON sekmesi: özel teklif kartları, takvim şeridi, paketlerin altında Reklam İzle + "Bugün kalan hak".
- Başlangıç Paketi'ni al: kart SAHİPSİN olarak soluk kalır.
- Vitrin: çubuk ve sayaç yavaş akar; son 3 saatte etiket görünür.

## Revizyon 67 testleri
- t108: merdiven sırası, LP çentiği, demotionRisk eşiği, uyarı şeridi, Pas/Görev kaynak kontrolleri. t41/t64 güncellendi (HEPSİNİ TOPLA, BUGÜNE GİT, dikey merdiven).

## Revizyon 68 testleri
- İstemci t109 (SocialUi), sunucu t108 (kapsam, pid, oyuncu kartı). t37/t43 yeni arayüze uyarlandı, t42 pid anahtarı.

## Revizyon 69 testleri
- Sunucu t110 (arkadaşlık, davet, klan, kapsamlar, kalıcılık), t108 / t47 uyarlandı. İstemci t111 (SOSYAL duman testi); t69 / t73 / t97 / t99 6 sekmeye uyarlandı.

## Revizyon 70 testleri
- Sunucu t112 (sohbet, hız sınırı, saklama sınırı, kalıcılık, filtre, ayar). İstemci t113 (ChatScene). t65 / t97 uyarlandı.

## Revizyon 71 testleri
- Sunucu t114 (engelle, sohbet gizleme, sustur, şikayet kuralları, kalıcılık). İstemci t115 (ENGELLENENLER sekmesi, onay akışları, şikayet penceresi).

## Revizyon 72 testleri
- İstemci t116: InputModal (doğrulama, sayaç, boş red, iptal/onay, DOM giriş + klavye kayması, Esc/Enter, amblem ızgarası, arama listesi, kaynakta `window.prompt` yok).
- Gerçek cihazda elle dene: SOSYAL > KLAN KUR; sohbette MESAJ YAZ (klavye açılınca pencere görünür mü); oyuncu kartı > ŞİKAYET ET > NOT.

## Revizyon 73 testleri
- t43, t85, t91, t97 `window.prompt` taklitlerinden `InputModal.inputModals.last` kullanımına geçti; t116 tüm `js/` klasöründe `window.prompt` arar.
- Elle: profilde kalem > DEVAM > ad penceresi; giriş ekranında KURTARMA KODU > YAZ.

## Revizyon 74 testleri
- t47 güncellendi (süzgeç etiketi, gövde dokunuşu = önizleme, kuşanınca sıçrama yok). t117 yeni: şerit, SIRA, kısa ekranda şerit yok, ton + ses, Hareketi azalt, paylaşılan önizleme (aynı işlevler), sayfadan KUŞAN, açı kaydırması.
- Elle: envanterde bir bayrağa dokun (önizleme), KUŞAN'a bas (kart yerinde kalır, ton + ses), şerit karosuna dokun, SIRA: NADİRLİK.

## Revizyon 75 testleri
- t118 yeni: sıcak sınır (saf), müttefik rengi, ormanda bölge ayrımı, kendi bölge taraması, bina aksanı, duman. t72 / t80 / t86 güncellendi; sunucu t59'a "ormanda bölge ayrımı >= 8" eklendi (testler paketle gelmez).
- Elle: iki oyuncu arası çatışmada pas çizgisi 20 sn görünür mü; ittifakta camgöbeği çizgi; kendi bölgede hafif tarama; fabrika/liman aksanı.


## Revizyon 76 testleri
- **t119**: krater tut-sonra-sol (5050 ms gecikme + 3200 ms solma), tavan dolunca en eskiyi atma, sayaç çift düşmez, düşük zoom'da 5 px minimum yarıçap, Hareketi azalt.
- **t120**: pan momentumu (eşik, ×0,92 sönüm, kare hızından bağımsızlık, durup bırakma, yeni dokunuş, sınır, pinch, Hareketi azalt / pil tasarrufu) ve tekerlek zoom yumuşatma (hedef, oturma süresi, imleç noktası, MAX_ZOOM, Hareketi azalt).
- **t121**: ÜSSÜM / HARİTA 56x56, etiket >= 11 px, simge üstte, 7 ekran boyutunda çakışma yok.
- **t122**: MapPanel saf işlevleri (boyama, yerleşim, dokunma -> karo, kamera çerçevesi) ve HUD entegrasyonu (kapalıyken sıfır maliyet, boyama aralığı, dokun-git, KAPAT, karartma, GERİ tuşu, yeniden boyutlandırma).
- Güncellenen: t19 (SIRALAMA / ÜSSÜM 56 px), t104 (krater süreleri).


## Revizyon 77 testleri
- **t123**: bomba türü -> ses eşlemesi, `distanceMix`, 5 bomba sentez imzalarının farklılığı, nükleer derinliği, hidrojen iki aşaması, coin tek tık (arpej yok), win / purchase yokluğu, olay -> ses eşlemesi (betray / pact / lost / stamp / fanfare), mesafe kısma (görüşte tam, uzakta kısık, benim / beni vuran tam, dinleyici yok / hata güvenli), `interrupted` / `suspended` onarımı, bayat ses zamanlamama, tek onarım, görünürlük ve Capacitor App olayları, EFEKT test sesi.
- Güncellenen: t4, t5, t25, t62, t104 (coin / click, win -> fanfare, purchase kaldırıldı, bomba adları).


## Revizyon 78 testleri
- **t124**: profil sınırları 6/10/16 ve `GameSettings` bağlantısı (pil tasarrufu / yüksek performans), ses sınırı (T2 atılır, T0 / T1 +2, click muaf ve sayılır, bitince yer açılır, atılan ses bekleme tüketmez, bitiş zamanı sentezden), uyarı ducking (0,5 / 1,2 sn, bomba 0,35, birleşme, süre dolumu), studio `needRunning` (suspended / interrupted atlanır, running çalar, SplashScene kuralları), conquer (alçalan 180->120, 400 ms, stamp çakışma, mikro görev), collapse (sentez, birleştirme, mesafe, benim binam tam ses, ayrı patlamalar ayrı), dokunulmayanlar.
- Güncellenen: t4 (conquer mikro görev).


## Revizyon 79 testleri
- **t125**: filtre (saf rakam muaf, harfli küfür hâlâ yakalanır), `format.js` birimleri + kopyaların aynı sonucu, red tablolarında sen/siz ve ünlem taraması, `COMMON` tek kaynak, `ALERTS.missile` kullanımı, arayüzde TAMAM / İPTAL / SAHİPSİN yok, terim (Füze Silosu, Savunma Karakolu, BOT).
- Güncellenen (metin / biçim beklentileri): t4, t9, t16, t18, t25, t37, t41, t42, t43, t44, t45, t47, t53, t68, t70, t73, t83, t97, t98, t99, t105, t106, t107, t109.


## Revizyon 80 testleri
- `t126.mjs`: titreşim migration (kapalı / açık / bozuk / removeItem yok / depolama yok), tek kaynak ve son seviye, safe-area probe CSS, Hareketi azalt glide, müttefik / sıcak sınır / toast renk uyarlaması.
- `t127.mjs`: t56 yerleşim denetiminin BÜYÜK HUD + ÇOK BÜYÜK metin sürümü (640x360, 667x375, 800x360).
- Elle (cihazda): eski bir Android'de çentik / kenar boşluğu; titreşimi KAPALI bırakıp güncelleme sonrası KAPALI kaldığını doğrula; renk körlüğü modunu maç içinde değiştirip müttefik sınırı rengini gör.

## Revizyon 81 testleri
- `t128.mjs`: iOS çekirdek kuralı (6 / 4 / 2 / yok), Android değişmedi, iOS tespiti. Elle: iPhone'da OTOMATİK kalite hangi seviyeyi seçiyor, 10 dk oyunda ısı koruyucu devreye giriyor mu.

## Revizyon 82 testleri
- `t129.mjs`: reklam zaman aşımı (başlamayan, çok uzun, hata, atlanan, eski sağlayıcı), `adStart` / `adEnd`, oyun sesi kısma (kullanıcı ayarı korunur), ölü banner kodu yok, `DEPLOYMENT.md` uyumu.
- Elle (cihazda, SDK sonrası): reklam sırasında oyun sesi kesiliyor mu, kapanınca geri geliyor mu; uçak modunda reklam isteyince 20 sn içinde hata çıkıyor mu ve düğme yeniden basılabiliyor mu.

## Revizyon 84 testleri
- `t130.mjs` (istemci): CrashGuard saf mantık (temizleme, 20 kayıt sınırı, eşik, biçim), kurulum (açılış öncesi hata -> ekran; hazır oyunda tek tük hata yalnız kayıt; 5 sn / 3 hata -> ekran; gürültü ve img hataları; tekrar yutma; DOM / depo yok), ekran stili (mat, 48 px, 11 px+, animasyon yok), main.js sırası, Ayarlar HATA KAYDI satırı, ağa gönderim yok, legal.js uyarısı, giriş ekranına dokunulmadı.
- `t130.mjs` (sunucu): hesap silme izleri (lider devri, mesajlar, başvuru, şikayet, arkadaş / engel, susturma, ayrılmış üyenin mesajları, davet bağı, diskte `accounts.json` + `.bak`).
- Elle (cihazda): hata ekranını görmek için geliştirici konsolunda bir hata fırlat; Ayarlar > Performans > Hata kaydı > KOPYALA ile panoya gelen metni kontrol et; hesabı silip aynı klandaki başka hesapta sohbetin ve üye sayısının doğru kaldığını doğrula.

## Revizyon 85 testleri
- `t131.mjs` (sunucu, 44 kontrol): kişilik tanımları (dondurulmuş, kaynak bonusu alanı yok, aralıklar), eşit dağılım + tohumla tekrarlanabilirlik, bot başına aktif aşama (3:30-5:00; 4:00'te hepsi aynı anda DEĞİL; güvenli mod / pasif eğitim), devralma nötr, yedek (yeni + ESKİ kişiliksiz yedek), bot hatası yalıtımı (tick düşmez, diğer botlar düşünür, hata seli yok), `rankIndex: 0`, 10 tohum x 59 bot denge sınırları (denge sayıları konsola yazılır).
- `t131.mjs` (istemci): bot "BOT" rütbesi (insan / dereceli / kabile değişmedi), lobi `[BOT]`, bot adı değişmedi, eğitim bitiş metni, doküman düzeltmesi.
- Elle (cihazda): lobi ve haritada BOT etiketi, 59 botlu gerçek maçta ilk 6 dakikada dalga hissi, kişilik farkının gözle görülmesi (Saldırgan erken, Savunmacı geç).

## Revizyon 86 testleri
- **Sunucu t132:** liveFlags birim (varsayılan hepsi açık, bilinmeyen ad uyarısı, sürüm karşılaştırma, ileti temizliği), hello: sürümsüz / eski / bozuk sürüm `update_required` + hesap açılmaz, yeterli sürümde `live` özeti ve sürüm eşiği sızmaz; bakımda reklam / satın alma / mağaza / lobi reddi, günlük giriş serbest, `link` kapalı; bomba bayrağı yalnız yeni bombayı reddeder; yönetici ucu yok.
- **İstemci t132:** eski sunucu (live yok) uyumu, live işleme, `update_required` kalıcı durum, sakin metinler, hello sürümü. t62 güncellendi (hello artık yalnız `clientVersion` taşır).
- Elle: `VANTAGE_MIN_CLIENT_VERSION=9.0.0` ile sunucuyu açıp istemciyi bağla: kart görünmeli, oyun girmemeli.

## Revizyon 87 testleri
- **İstemci t133:** metin biçimleri (emoji / ünlem yok, maç ve klan metninde kod yok, sıra yoksa atlanır), paylaşım zinciri sırası (eklenti -> native -> pano -> none, iptal yedeğe düşmez), davet etiketi, statik import yok, package.json satırı.
- Elle (cihaz turu): davet / maç / klan paylaşımı gerçek share sheet'te açılıyor mu.

## Revizyon 88 testleri
- **İstemci t134:** `bombFacts` (config değerlerinden türer, Kimyasal "toprak kalır"), `tradeRiskLine`, emoji / ünlem yok, HUD bağlantısı, halka ve kart bilgisinin zaten var olması, 10-C aracının dosya yazmaması ve setup.sh'a girmemesi.
- Elle (cihaz turu): bomba hedeflerken banner satırı sığıyor mu; liman kartı satırı 10 px okunuyor mu.

## Revizyon 89 testleri
- **İstemci t98 / t54 (güncellendi), t135 (yeni):** 11 adım sırası sunucuyla aynı, brifing 11 görev / 5 satır, ilerleme çubuğu (nokta yok), üst üste adımında hayalet yalnızca mevcut Fabrikada geçerli, Liman kıyı, Gemi, SAM, Silo, bomba aşamaları (düğme, Napalm, hedef, ATEŞLE), ünlem / emoji yok.
- **Sunucu t46 / t49 (güncellendi), t135 (yeni):** gerçek soket akışında 11 adım, aynı köke ikinci Fabrika = stack (başka kök sayılmaz), reddedilen gemi / siloda bomba sayılmaz, ödül tek sefer.
- Elle (cihaz turu): eğitimi baştan sona oyna (süre 6-8 dk civarı mı), "Üst üste" adımında başka yere koymaya çalış (ret metni), kıyısız başlangıçta Liman yönlendirmesi, bomba aşamalarındaki çerçeveler ekranda doğru yerde mi, ilerleme çubuğu okunuyor mu.

## Revizyon 90 testleri
- c1/t136: armScene, geri tuşu giriş penceresi, sayaç yeniden hedefleme.

## Revizyon 92 testleri
- c1/t137: InterstitialPolicy (3 maç, 90 sn, grace, oturum max, mağaza çıkışı yok), AgeGate, AdMobProvider (sahte eklenti: UMP -> ATT -> SDK sırası, SSV alanları, TEST birimleri), AdsService entegrasyonu.
- s1/t136: SSV imza doğrulama (ECDSA), anahtar önbelleği, nonce / transaction_id / ihlal sınırı, Express işleyicisi, Destekçi $4.99 / 25 Jeton.


## Revizyon 93 testleri

- `c1/t138.mjs` — giriş pencerelerinde (metin, seçenek ızgarası, arama) düğmeler oluşur oluşmaz yerinde.
- `c1/t139.mjs` — ana menü: teklif sütunu (çakışma yok, >= 48 px, satın alınan görünmez), DERECELİ aynı boyut, ilk giriş kilidi (örtü, geri tuşu, kilit kalkışı), taktik harita arka planı.
- `c1/t91.mjs` — eğitim işareti hesap başına (aynı cihazda yeni hesap eğitime girer).
- `c1/t101.mjs` — geri çek tek dokunuş; inşa kartında yalnızca ad / ücret / eksik.
- `c1/t45.mjs` — tepki listesi açıkken düğme KAPAT.
- `c1/t37.mjs` — saat sabitlenir (gece yarısı bağımlılığı yok).
- `s1/t137.mjs` — karakol yavaşlatması (gerçek savaş motoru), karakolun yıkılması, yığın geliri (pasif, kamyon, gemi).
- `c1/t140.mjs` — eğitimde ATLA yok, 11 adım sunucu listesiyle aynı, takılma güvenlik ağları.
- `c1/t98.mjs` — eğitim istemci akışı (ATLA'sız): brifing, 11 adım sırayla, zafer, bitiş kartı.


## Revizyon 94 testleri

- `s1/t138.mjs` — lobi sunucusu (114 kontrol): `PartyStore` kuralları (davet, kod, hazır onayı, lider devri, mod sınırları, lig farkı), 10 / 5 üye sınırı, yer ayırma ve aynı odaya atomik giriş, yabancıların girememesi, ittifak yok, Hızlı XP bonusu, Dereceli LP kesintisi, özel maç (ödülsüz, anında başlama, yapay zekâ doldurma), çevrimdışı / çıkış, kaynak korumaları.
- `c1/t141.mjs` — lobi istemcisi (~100 kontrol): sebep / olay metinleri, `ClientWorld` durumu ve `joinLobby` yükü, `PartyRouter`, `GameScene.init`, Sosyal > LOBİ sekmesi (kurma, kodla katılma, davet, mod, özel maç ayarı, hazır onayı, onaylı çıkarma / devir / ayrılma, davet satırları), Menü LOBİ düğmesi ve davet penceresi.
- `c1/t115.mjs` — Sosyal sekme sayısı 5 (LOBİ eklendi).
- Sunucu paketi beklenen sonuç: 68 dosya `code=0`; istemci paketi: 104 grup, 6879 kontrol, 0 hata.


## Revizyon 95 testleri

Sunucu paketi (`/tmp/s1`): `s1/t139.mjs` (119 kontrol): klan veri tabloları (seviye, KP formülü, hedef ölçekleme, sandık tablosu, lig), `server/clanProgress.js` birim testleri (KP yazımı, görev kalıcılığı, "birlikte" tekilleştirme, sandık alma + sıralı kozmetik + yedek Jeton, hafta dönüşü + geçen hafta toleransı, kişi başı tavan, seviye atlama, sıralama: lig süzgeci / geçen hafta / ilk 20 + kendi sıran), `ClanStore` kalıcılığı (eski kayıt yükleme, ayrılma / silme), soket akışları (hafta, alma, sıralama), gerçek lobi maçı (2 klan üyesi -> `reward.clan`, birlikte = 1), özel maç ve AFK maç KP vermez, hız sınırı, kaynak korumaları. `s1/t47.mjs`: `addTokens(` izin listesine `clanProgress.js` eklendi.

İstemci paketi (`/tmp/c1`): `c1/t142.mjs` (86 kontrol): `fmtNum` / `leftText`; sebep metinleri; Sosyal > KLAN: `KLANIM | HAFTA | SIRALAMA` (klansızda `KLAN ARA | SIRALAMA`), seviye kartı, 3 görev, 3 sandık ve durumları, SANDIKLARI AL (toast: Jeton + kozmetik adı, red mesajı, pasif düğmeler, geçen hafta sandığı), SIRALAMA (yük, süzgeçler, boş durum, hata, eski cevabın yeni süzgeci ezmemesi), emoji / ünlem / TAMAM / İPTAL yok, en küçük yazı 11 px; R94 mükemmelleştirme: `returnToParty` / `againLabel` / `rejoinLobby`, Menü `_partyRedirect`, `HUD._refreshEnd` ile uçtan uca maç sonu satırları (özel maç, grup bonusu, klan KP / seviye / görev / tavan, LP kesintisi).

Çalıştırma: `cd /tmp && bash runall.sh c1` -> `DIR=c1 suites=105 checks=6965 fails=0`; sunucu: 69 dosya, hepsi `code=0`. Not: `t46` / `t48` işlemci yüküne duyarlıdır; paralel çalışırken seyrek zaman aşımı verirse tek başına yeniden çalıştırın (`node t48.mjs`).

Cihazda elle deneme listesi (R95):
1. Klan sekmesi: KLANIM / HAFTA / SIRALAMA geçişleri; HAFTA'da yükleme sonrası görev ve sandıklar.
2. Klan üyesi maç oyna (en az 2 sayılan maç): maç sonu kartında "Klan puanı +N"; HAFTA'da puanın arttığı.
3. SANDIKLARI AL: Jeton cüzdana düşer, aynı sandık ikinci kez alınamaz.
4. SIRALAMA: GEÇEN HAFTA ve lig süzgeçleri; kendi klan satırı vurgulu.
5. Lobiden maça gir: bitişte düğme LOBİYE DÖN; dolu lobideyken HIZLI MAÇ -> LOBİ yönlendirmesi.


## Revizyon 97 testleri

`c1/t143.mjs` (60 kontrol): `offerCard.js` (sıra, süre metinleri, son gün / son saat, koşullar, Maaş yenileme, detay gövdesi, mağaza karşılığı yalnızca bilinen fiyatlarda, emoji / ünlem / TAMAM / İPTAL yok, satır uzunluğu, determinizm), menü (kart + DİĞER TEKLİFLER, 3 / 2 satırlı etiket, detay penceresi, KAPAT, SATIN AL yönlendirmesi, çift pencere engeli, meşgulken / eğitim kilidinde açılmaz, 4 ekran boyutunda çakışma yok, 30 sn yenileme), `StoreScene.init` `buy` doğrulaması, kaynak korumaları. `c1/t139.mjs` yeni düzene uyarlandı.

Çalıştırma: `cd /tmp && bash runall.sh c1` -> `DIR=c1 suites=106 checks=7036 fails=0`.

Cihazda elle deneme (R97):
1. Yeni hesap: sağ üstte BAŞLANGIÇ kartı (3 satır, kalan gün), altında DİĞER TEKLİFLER (2).
2. Karta dokun: detay penceresi; KAPAT hiçbir şey almaz; SATIN AL Mağaza'yı açar ve satın alma başlar.
3. Başlangıç alınınca kart Haftalık olur; Haftalık geri sayımı hafta sonunu gösterir.
4. Küçük telefon: kart kompakt (2 satır) ya da gizli; yazı kesilmiyor mu?


## Revizyon 98 testleri
Çalıştırma: `cd /tmp && bash runall.sh c1` (yeni: `t144.mjs` = popup kararı + menü akışı, eğitim yarıçapı, Cephanelik dokunma alanları, JETON düğmesi, reklam kartı).

Cihazda elle deneme (R98):
1. 2+ maç oynamış hesap: menüye girince ~2 sn sonra ÖZEL TEKLİF popup'ı; KAPAT -> 3 gün çıkmaz; İNCELE -> detay penceresi; aynı gün yeniden girince çıkmaz.
2. Yeni hesap / eğitim: popup yok. Maç sonu menü dönüşünde geçiş reklamı varsa popup yok.
3. Eğitim: başlangıç toprağı belirgin büyük; Füze Silosu rahat sığar. Normal maç aynı büyüklükte.
4. Cephanelik: çiplere, SAHİP OLDUKLARIM / SIRA düğmelerine ve kart düğmesine parmakla kolay basılıyor mu; küçük ekranda liste alanı yeterli mi.
5. Mağaza: sağdaki JETON düğmesi büyük, simge + bakiye; diğer sekmeler kaymıyor.
6. Mağaza > JETON: "ÜCRETSİZ JETON" başlığı, geniş reklam düğmesi, kalan hak, yenilenme sayacı (Türkiye gece yarısı).

## Revizyon 99 testleri (AdMob test)
`c1/t145.mjs`: test birimleri / örnek kimlikler, eklenti içe aktarımı, native yama betiği (idempotent, canlıda örnek kimlik yasağı), package.json bağımlılığı.
Telefonda deneme: `npm install` -> `npx cap add android` -> `npm run cap:sync` -> Android Studio ile yükle. Mağaza > JETON > REKLAM İZLE (Google test ödüllü reklamı); 4. maçtan sonra geçiş reklamı ("Test Ad" etiketi).

## Revizyon 100 — Savaş gemisi / liman denize açılma

- [ ] Denize açılan kenarı limanın sağ ya da alt tarafında olan bir liman kur (liman bittikten sonra) ve İNŞA, SAVAŞ GEMİSİ ile limana yakın denize dokun: "uygun yer" yeşili çıkmalı, gemi kurulmalı.
- [ ] Aynı liman ile ÇIKARMA başlat (karşı kıyıya): "deniz yolu yok" hatası çıkmamalı.
Testler: `t146` (sunucu).

## Revizyon 91 — Gömülü yazı tipleri

- [ ] `npm install` sonra `npm run build`: "[verifyBuild] TAMAM ... 8 gömülü yazı tipi dosyası mevcut" yazmalı.
- [ ] Tarayıcı Ağ sekmesi: `fonts.googleapis.com` / `fonts.gstatic.com` isteği OLMAMALI; `assets/rajdhani-...woff2` ve `black-ops-one-...woff2` yerelden gelmeli.
- [ ] Menüde başlıklar stencil (Black Ops One) görünmeli; Ğ Ş İ ı Ö Ç Ü harfleri doğru çıkmalı (ör. oyuncu adı "ĞÜŞİÖÇ ı").
- [ ] Android'de uçak modunda aç: yazılar aynı görünmeli (eskiden sistem yazısına düşerdi).
Testler: `t147`, `t24`, `t77`.

## Revizyon B1 — Kapasite, anayasa, boot, hitap dili

- [ ] `VANTAGE_MAX_ROOMS=1` ile sunucuyu aç: ikinci eşzamanlı lobi isteğinde "Sunucu yoğun. Biraz sonra tekrar denenebilir." çıkmalı; mevcut lobiye katılma çalışmalı.
- [ ] Eğitim (ilk maç) bu sınırdan etkilenmemeli (yeni hesap, `VANTAGE_MAX_ROOMS=1` iken eğitim açılır).
- [ ] Öğretici son adımında "GERÇEK MAÇA GİR" düğmesi titremeden / büyüyüp küçülmeden durmalı.
- [ ] Ayarlar > Hareketi azalt AÇIKKEN zafer ve fırtına animasyonu oynamamalı; KAPALIYKEN oynamalı.
- [ ] Ayarlar > Ses: kaydırıcıyı parmakla iz çevresinden (yaklaşık 48 px bant) tutmak kolay olmalı.
- [ ] Profil: İSİM DEĞİŞTİR düğmesinin alt / üst kenarına dokunmak da çalışmalı.
- [ ] Metinlerde "sen / siz", "-sın / -sin" ve "SEN" kalmamalı; maç raporunda "Ben: ..." satırı, sohbette kendi mesajında "BEN" etiketi görünmeli.
Testler: `t148` (sunucu), `t149`, `t98`, `t14`, `t32`, `t91` (istemci).


## Revizyon B2a — Hijyen (dokunma, gri düğmeler, eğitim ATLA, bot gecikmesi)

- [ ] Ana menüde kalem simgesine ve jeton chip'ine kenarlarından dokunmak çalışmalı (48 px alan); uzun isim kalemin altına girmemeli.
- [ ] Sunucuda `VANTAGE_FLAGS_OFF=ranked` ile aç: ana menüde DERECELİ "ŞU AN KAPALI" gri görünmeli, dokununca "Bu özellik şu an kullanılamıyor." çıkmalı, sahne açılmamalı.
- [ ] `VANTAGE_FLAGS_OFF=shop`: Mağaza jeton paketleri, ürün SATIN AL düğmesi ve Sezon Pası SATIN AL / ATLAT gri olmalı; `offers`: özel teklif / maaş kartlarındaki fiyat düğmeleri gri; `ads`: REKLAM İZLE (mağaza, çıkış penceresi, maç sonu XP x2) gri.
- [ ] Yeni hesapla eğitimde görev kutusunda ATLA görünmeli; dokununca ödül kaybı yazan onay açılmalı; VAZGEÇ eğitimi sürdürmeli; ATLA ana menüye dönmeli ve Jeton / XP verilmemeli.
- [ ] Eğitimi 6 kez yarım bırakıp yeniden gir: yine eğitim odası açılmalı (deneme sınırı yok).
- [ ] 3'ten az maçı olan hesapla hızlı maç: botlar yaklaşık 6. dakikadan sonra saldırmalı; 3+ maçlı hesapla yaklaşık 4. dakikadan sonra.
- [ ] Lobi ve klan üye listesinde kendi satırı altın çerçeveli, "(ben)" yazısı olmamalı.
Testler: `t150` (istemci ve sunucu), `t98`, `t140`, `t141`, `t149`, `t46` (sunucu).


## Revizyon B2b — Amblem simgeleri, süzgeç, kontrast, rozet, Fabrika botu

- [ ] Mağaza > Amblem: tüm kartlarda emoji değil mat tek renkli simge görünmeli (hayvanlar, araçlar, semboller); rengi ürün vurgu rengini izlemeli; açılışta takılma / gecikme olmamalı (dokular tembel üretilir).
- [ ] Envanter amblem sekmesi, şerit karoları, Sezon ödül kartı, haritada oyuncu plakasındaki rozet, seçili bölge panelindeki rozet: simge görünmeli, taşmamalı. Telefonda 26-40 px'te zayıf simgeler (palmiye, kanguru, kano, eldiven, kurdele, pazı) gözle denetlenmeli.
- [ ] Ad / sohbet: "sikiş", "yarak", "siiiktir", Kiril eş görünümlü harflerle yazılmış küfür engellenmeli; "oynayarak", "Sikkim", "Shiitake", "Mall" geçmeli.
- [ ] Ayarlar / mağaza / menüde soluk yazılar (sürüm numarası, ipuçları, Jeton / Dereceli vurgusu) önceki sürümden biraz açık ve okunur olmalı; renk tonu değişmemeli.
- [ ] Başka hesaptan arkadaş isteği gönderilince ana menü SOSYAL sekmesinde rozet (1, 2 ... "9+") hemen görünmeli; geri alınınca / kabul edilince / engellenince silinmeli.
- [ ] Ekonomist botlu maçta (hızlı / özel) bot Şehirlerinin yanında en çok 2 Fabrika kurmalı; diğer kişilikler Fabrika kurmamalı.
- [ ] Sosyal sekmesinde KODU PAYLAŞ, KLANI PAYLAŞ vb. düğmelere kenarlarından dokunmak çalışmalı (48 px).
Testler: `t153`, `t24`, `t4`, `t9`, `t30`, `t141`, `t151`, `t152` (istemci); `t10`, `t11`, `t131`, `t151`, `t152` (sunucu).

## Revizyon B2c — Bakım modu gri, lobide Dereceli gri, bağlantı gelmeden düğmeler gri

- [ ] Uygulamayı açarken (hello cevabı gelmeden, ör. yavaş ağ) ana menüde HIZLI MAÇ ve DERECELİ düğmeleri kısa süre GRİ olmalı, bilgi gelince normale dönmeli. Gri iken dokunuş "Sunucu bilgisi bekleniyor." demeli, maça girmemeli.
- [ ] Sunucuda bakımı aç (`VANTAGE_MAINTENANCE`): ana menüde HIZLI MAÇ gri, DERECELİ etiketi "BAKIMDA"; Mağaza paketleri / teklifler / REKLAM İZLE gri ("Sunucu bakımda"); Sezon SATIN AL / ATLAT gri; dokunuş "Sunucu bakımda." demeli. Devam eden maç, giriş ve hesap görünümü etkilenmemeli.
- [ ] Bakımı kapat: açık oturumda bir sonraki hesap yenilemesinde (ya da yeniden bağlanınca) düğmeler normale dönmeli.
- [ ] Sosyal > LOBİ: `ranked` bayrağı kapalıyken (`VANTAGE_FLAGS_OFF=ranked`) DERECELİ seçeneği gri, dokunuş "kullanılamıyor" demeli; HIZLI MAÇ lobisinde BAŞLAT açık kalmalı; lobi modu DERECELİ iken BAŞLAT gri olmalı.
- [ ] Wi-Fi'yi kapatıp aç: bağlantı geri gelene kadar bayrağa bağlı düğmeler gri, sonra normal.
Testler: `t154`, `t141`, `t150`, `t132`, `t86` (istemci). Sunucu değişmedi.

## Revizyon D — Biyom dokusu, kutup karı, renk dağıtımı, erişilebilirlik deseni

- [ ] Haritada sahipli bölgede dağ / çöl / orman dokusu eskisinden biraz belirgin görünmeli; oyuncu rengi AYNI olmalı.
- [ ] Kuzey ucu (Grönland, Kanada, Rusya kuzeyi) mat gri-mavi kar görünmeli; kenarı düz çizgi olmamalı; dağlar kutupta da dağ kalmalı. Kar üzerinde kendi halkan (soluk sarı) ve sahip rengi net okunmalı. Güneyde kar OLMAMALI.
- [ ] Kutupta başlayan oyuncunun (sık görülür) bölgesi kar üzerinde ayrışmalı.
- [ ] Ayarlar > Renk körlüğü (üç mod): yakın başlayan oyuncuların renkleri ayrışmalı; yine de ayrışmayan yan yana bölgeler birkaç saniye içinde çizgi / nokta vb. desen almalı; desen titremeden kalıcı olmalı; kozmetik desen kuşanmış oyuncuya ücretsiz desen verilmemeli. Mod kapalıyken hiç desen çıkmamalı.
- [ ] Çoklu oyunculu maçlarda kalabalık başlangıçlarda komşu renkler eskisinden daha ayrışık olmalı.
Testler: `t155`, `t52` (istemci); `t156`, `t59` (sunucu).

## Revizyon E — Harita B (600x240), gerçek enlem biyomu, Voronoi başlangıç

- Sunucu `t157` (Voronoi: 60 benzersiz ova, önbellek / dondurma, CV < eski, en az 12 aralık, insanlar >= 18, K=6/10/20/40) ve `t158` (kutup serbest, enlem kuralı yok).
- Cihazda bak: (1) harita uzaklaşınca biyom kuşakları (çöl / tropik / tayga / kar) makul mü; (2) boğazlar geçilebilir mi; (3) 60 kişilik maçta başlangıçlar eşit dağılmış mı; (4) kar üstünde doğan oyuncunun rengi okunuyor mu; (5) 3000x1200 doku düşük cihazda akıcı mı; (6) lobi -> maç geçişinde ilk hesapta takılma var mı.
- Bilinen: oyun hızı / ekonomi yeni alana göre ayarlanmadı.

## Revizyon F — Kod temizliği

- İstemci 115 süit (t74 silindi), sunucu 77 süit; ESLint 0 uyarı.
- Cihazda ayrıca bakılacak yeni şey yok. Giriş ekranı, IAP ve Auth mod seçimi değişmedi (`DevTools.resolveServiceMode`): üretim derlemesinde yine 'live'.
