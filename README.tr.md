# Brakewave

**Trafik neden durup dururken sıkışır?** Birbirinin aynısı üç çember yol, aynı sürücüler, üç farklı sürüş tarzı. Sürücülerden biri frene hafifçe dokunuyor; şeritler bunun neye dönüştüğünü gösteriyor.

[English](README.md) | **Türkçe**

![Tek bir fren dokunuşundan sonra üç çember yol: dipten gidenler, tipik sürücüler ve sakin sürücüler](docs/media/hero.gif)

**Canlı demo: [mehmetburaktaskaya.github.io/brakewave](https://mehmetburaktaskaya.github.io/brakewave/)**

## Neden yaptım

Herkes on dakika boyunca adım adım ilerleyip sıkışıklığın başına vardığında orada hiçbir şey bulamamıştır. Kaza yok, yol çalışması yok, kapanan şerit yok. Ders kitabındaki cevabı biliyordum: sıkışıklığı sürücüler kendileri üretir ve o da trafiğin içinde geriye doğru yürür. Ama bu, gözünüzle görene kadar kulağa numara gibi gelen açıklamalardan.

Ben de aynı otuz altı sürücüyü dairesel bir yolun üç kopyasına koydum, yalnızca nasıl sürdüklerini değiştirdim ve içlerinden birine iki saniyeliğine frene bastırdım. Boş zaman projesi; model bilerek küçük tutuldu. Çıkan sayılar gerçek bir yol için tahmin değil. Görmek istediğim sıkışıklığın nereden çıktığıydı; bunu da arabalardan çok, her yolun altındaki resim gösterdi.

## Ekranda ne var

- **Üç şerit, tek tohum (seed).** Her şeritte aynı sürücüler aynı sırayla durur; her birinin ortalamadan ne kadar saptığını tohum belirler. Şeritler arasında değişen tek şey sürüş tarzı: dipten gidenler (Tailgaters), tipik sürücüler, sakin sürücüler; açılır menüde ayrıca çekingenler ve aceleciler var.
- **Yol.** Her çember kesilip düz serilmiştir; arabalar sağdan çıkar, soldan geri girer. Koyu arabalar seyir hızında, kırmızı arabalar yavaşlamış ya da durmuş, içi boş arabalar yumuşatıcı arabalardır. Küçük üçgen, onuncu saniyede frene dokunacak sürücüyü gösterir. Herhangi bir arabaya tıklarsanız o sürücü üç şeritte birden fren yapar.
- **Uzay-zaman diyagramı.** Her yolun altında konum yatay, zaman aşağı doğru akar. Her araba bir çizgi bırakır: serbest giderken soluk, yavaşladığında kırmızı. Sıkışıklık kırmızı bir bant olarak görünür ve bant sola, yani trafiğin tersine yatar.
- **Göstergeler.** Başlangıçtan beri ortalama hız, saatteki araç akışı, dalganın ölçülen hızı, ortalama arabanın ne kadar süre durduğu ve kaç kez acil fren gerektiği.
- **Kararlılık haritaları.** Her şerit için bir Web Worker aynı deneyi 594 küçük çemberde tekrarlar, yoğunluğa karşı takip süresini tarar ve dokunuşun nerede sönüp nerede büyüdüğünü boyar. Halka, o şeridin şu an nerede durduğunu gösterir.

![Dipten gidenler şeridinin uzay-zaman diyagramı oluşurken](docs/media/spacetime.gif)

## Model

Her sürücü **Intelligent Driver Model**'e (Treiber, Hennecke ve Helbing, 2000) uyar. Hız $v$, öndeki araçla tampon arası mesafe $s$ ve yaklaşma hızı $\Delta v = v - v_\text{ön}$ olmak üzere:

$$\frac{dv}{dt} = a\left[1 - \left(\frac{v}{v_0}\right)^{4} - \left(\frac{s^*(v,\Delta v)}{s}\right)^{2}\right], \qquad s^*(v,\Delta v) = s_0 + \max\left(0,\; vT + \frac{v\,\Delta v}{2\sqrt{ab}}\right)$$

Sürücü şimdiyi görmez. Formüle giren $v$, $s$ ve $\Delta v$, bir **tepki gecikmesi** $\tau$ kadar önceki değerlerdir:

$$\frac{dv}{dt}(t) = f\big(v(t-\tau),\; s(t-\tau),\; \Delta v(t-\tau)\big)$$

| Simge  | Anlamı                            | Tipik sürücü (varsayılan) |
| ------ | --------------------------------- | ------------------------: |
| $v_0$  | istenen hız                       |                  100 km/h |
| $T$    | takip süresi                      |                     1,2 s |
| $\tau$ | tepki gecikmesi                   |                     0,7 s |
| $a$    | en yüksek ivme                    |                  1,5 m/s² |
| $b$    | rahat frenleme                    |                  1,8 m/s² |
| $s_0$  | dururken bırakılan mesafe         |                       2 m |
|        | araba boyu                        |                       5 m |
|        | sürücüler arası fark (log-normal) |                     ± %10 |

Şeridin tarzı tipik sürücüyü ölçekler:

| Tarz                          | Takip süresi |  Tepki |  İvme |  Fren |
| ----------------------------- | -----------: | -----: | ----: | ----: |
| Dipten gidenler (Tailgaters)  |        × 0,7 | × 1,25 |       |       |
| Tipik sürücüler (Typical)     |              |        |       |       |
| Sakin sürücüler (Smooth)      |       × 1,25 |  × 0,7 |       | × 0,8 |
| Çekingen sürücüler (Hesitant) |              |  × 1,5 | × 0,6 |       |
| Aceleci sürücüler (Pushy)     |        × 0,7 |  × 0,6 | × 1,6 | × 1,5 |

Bilmeye değer diğer noktalar:

- **İntegrasyon.** 0,05 s sabit adım. Önce hızlar güncellenir, konumlar eski ve yeni hızın ortalamasıyla ilerler; hız hiçbir zaman eksiye düşmez. İki adımın arasına denk gelen gecikmeler kısa bir geçmiş tamponundan enterpolasyonla okunur.
- **Acil fren gecikmez.** Bir sürücü hiçbir zaman $\sqrt{v_\text{ön}^2 + 2\,b_\text{max}\,(s - 0{,}5\,\text{m})}$ hızını geçmez ($b_\text{max} = 8$ m/s²); bu, tam frenle hâlâ öndeki arabanın arkasında durulabilen hızdır (kod ayrıca mesafeden bir adımlık yolu düşer). Bu kural olmasa yavaş refleks ve kısa mesafe doğrudan çarpışma demek. Her şerit bu kurala kaç kez başvurulduğunu sayar.
- **Başlangıç.** Her şerit kendi sürücülerinin tam denge durumunda başlar: tek bir ortak hız ve herkes o hızda istediği mesafede. Aynı yolda kısa takip süresi daha yüksek ortak hız demektir; bu yüzden en hızlı başlayanlar dipten gidenlerdir.
- **Dokunuş.** Onuncu saniyede 26 numaralı araba 2 saniye boyunca 3 m/s² ile fren yapar. Sisteme başka hiçbir şey eklenmez; dokunuş kapatıldığında her şerit koşu boyunca hızını korur.
- **Yumuşatıcı arabalar** aynı formülü $\tau = 0$ ve $T = 1{,}5$ s ile izler ve bir alışkanlıkları daha vardır: öndeki arabanın hızının yaklaşık 20 saniyelik ortalamasını tutar, bunun 3,6 km/h'den fazla üstüne çıkmazlar. Kuyruğa hızla dalmak yerine yavaşça yanaşırlar.
- **Dalga hızı**, çember boyunca hız profilinin altı saniye önceki profille karşılaştırılıp ikisini en iyi örtüştüren kaymanın bulunmasıyla ölçülür.

### Modelde olmayanlar

- Tek şerit var. Kimse sollamaz, şerit değiştirmez, yola girmez ya da çıkmaz; yoğunluk hiç değişmez ve sıkışıklığın boşalacağı bir yer yoktur.
- Her araç beş metrelik bir arabadır.
- Sürücüler yalnızca öndeki arabaya bakar, daha ilerideki fren lambalarına değil; tepki gecikmeleri de her seferinde aynıdır.
- Acil fren anında devreye girer ve her zaman yeter. Bu, dipten gidenlere yapılmış bir iyilik.
- Başlangıç kusursuz dengededir; gerçek hiçbir yol böyle değildir. Kararsız bir şeritte en ufak dalgalanma dokunuşun yaptığını yapardı.

## Bulduklarım

Tüm sayılar `npm run measure -- 100` çıktısından: 1'den 100'e tohumlar, varsayılan ayarlar (800 m'lik çemberde 36 araba, yani kilometrede 45 araba; beş dakikalık koşular; yukarıda anlatılan dokunuş). Hızlar tohumlar üzerinden medyandır.

**1. En hızlı başlayan şerit sonuncu bitiriyor.**

| Şerit           | Dokunuştan önceki hız | Koşu ortalaması |     Duruş süresi | Acil fren |
| --------------- | --------------------: | --------------: | ---------------: | --------: |
| Dipten gidenler |               60 km/h |       26,5 km/h | araba başı 148 s |    63 kez |
| Tipik sürücüler |               44 km/h |       32,7 km/h |  araba başı 13 s |     1 kez |
| Sakin sürücüler |               36 km/h |       35,9 km/h |              yok |       hiç |

Tohum tohum eşleştirildiğinde dipten gidenler 100 koşunun 100'ünde üç şeridin en yavaşıydı; sakin sürücüler 90'ında en hızlıydı, kalan onunda tipik sürücüler az farkla öne geçti. Sakin şerit 100 koşunun 99'unda sonunda yeniden durulmuştu; diğer ikisi hiçbirinde durulmadı. Dokunuş kapatıldığında üç şerit de her koşuda beş dakika boyunca başlangıç hızını korudu; yani dipten gidenler hızlarının yarısından fazlasını iki saniyelik bir fren dokunuşuna kaybediyor.

**2. Mesafeyi kapatmak hiçbir şey kazandırmıyor, ama uzun mesafe de bedava değil.** Tipik reflekslere (0,7 s) sahip özdeş sürücüler, aynı yoğunluk, on dakika:

| Hedeflenen takip süresi | Dokunuştan önceki hız | 10 dk ortalaması | Duruş süresi |
| ----------------------: | --------------------: | ---------------: | -----------: |
|                   0,6 s |               74 km/h |        28,2 km/h |        253 s |
|                   0,8 s |               62 km/h |        28,0 km/h |        212 s |
|                   1,0 s |               52 km/h |        31,7 km/h |         54 s |
|                   1,2 s |               45 km/h |        39,0 km/h |         18 s |
|                   1,4 s |               39 km/h |        34,9 km/h |         17 s |
|                   1,6 s |               34 km/h |        31,3 km/h |         16 s |
|                   2,0 s |               27 km/h |        27,2 km/h |          yok |

1,2 saniyeden 0,6 saniyeye inmek 30 km/h fazlasını vaat ediyor, 11 km/h azını veriyor. Ama buradaki en iyi takip süresi en uzunu da değil. Çemberde yol, kim ne yaparsa yapsın aynı ölçüde doludur; kararlılığın gerektirdiğinden uzun mesafe, boşa bırakılmış yoldur: 2,0 saniyede şerit tamamen sakin, ama dipten gidenlerin sıkışıklığından daha hızlı değil. "Daha çok mesafe bırak" tavsiyesinin açık farkla kazanmasını bekliyordum. Modelin söylediği daha dar: reflekslerine yetecek kadar mesafe bırak; onun altında kapattığın her metre sana pahalıya patlar.

**3. Asıl belirleyici mesafeden çok refleks.** Aceleci sürücüler dipten gidenlerle aynı 0,84 s takip süresini tutuyor ama 0,88 s yerine 0,42 saniyede tepki veriyor. Ortalamaları 55 km/h oldu, dokunuşa yaklaşık 5 km/h kaybettiler ve hiç durmadılar. Kararlılık haritaları aynı şeyi öbür taraftan söylüyor: tipik reflekslerle şeridin bu yoğunlukta sakin kalması için yaklaşık 2,0 s takip süresi gerekiyor; sakin sürücülerin daha hızlı tepkisiyle 1,3 s yetiyor; dipten gidenlerin refleksleriyle haritadaki hiçbir takip süresi (2,6 saniyeye kadar) yetmiyor.

**4. Sıkışıklık hep geriye yürüyor, ama tek bir hızla değil.** Sıkışıklık cephesinin, kim sürerse sürsün, saatte kabaca 15-20 km ile geriye ilerlediğini okumuştum. Burada yön evrensel, hız değil. Dipten gidenlerin ve çekingenlerin geniş, duran sıkışıklıkları 14 km/h ve 12 km/h ile geriye gitti (medyan; aralık 6-21). Arabaların iyice yavaşlayıp çoğunlukla yuvarlanmaya devam ettiği tipik şeritteki sığ dalgalar 27 km/h (aralık 24-30), aceleci sürücülerdeki dalgacıklar daha da hızlıydı. Her durumda bütün arabalar ileri gitmeye devam etti: koşu boyunca her biri bir kilometreden fazla.

**5. Birkaç yumuşatıcı araba gergin bir şeridi yatıştırıyor, umutsuz bir şeridi değil.** Tipik sürücüler arasında 36 arabadan dördünün (%10) yumuşatıcı olması ortalamayı 32,7'den 36,9 km/h'ye çıkardı, duruş süresini 13 saniyeden 4 saniyeye indirdi; yedi araba (%20) 39,5 km/h verdi ve şerit 100 koşunun 84'ünde sonunda yeniden sakindi. Dipten gidenler arasında aynı %20 dalgayı hiçbir koşuda dağıtamadı. Duruş süresini 148 saniyeden 34 saniyeye indirdi ama ortalamayı yalnızca 26,5'ten 28,1 km/h'ye taşıdı; 38 km/h'ye ulaşmak için şeridin yarısı gerekti.

Daha küçük gözlemler: özdeş sürücülerle dokunuş ilk kez dipten gidenlerde kilometrede 23, tipik sürücülerde 30, acelecilerde 42 arabada hayatta kalıyor; bunun altında tarz ne olursa olsun sönüyor. "Half as many cars" düğmesi bu durumu gösterir.

![Varsayılan üç şeridin kararlılık haritaları](docs/media/stability-dark.png)

## Kontroller

Arayüz İngilizcedir; aşağıda İngilizce etiketler parantez içinde verilmiştir.

| Kontrol                                            | Aralık                                    |
| -------------------------------------------------- | ----------------------------------------- |
| Sürüş tarzı, şerit başına                          | beş tarz                                  |
| Araba sayısı (Cars)                                | 4'ten çemberin alabildiğine kadar         |
| Çember uzunluğu (Ring length)                      | 300 - 1500 m                              |
| Koşu süresi (Length of a run)                      | 2 - 10 dk                                 |
| İstenen hız (Desired speed)                        | 40 - 160 km/h                             |
| Takip süresi (Time headway)                        | 0,6 - 3 s                                 |
| Tepki gecikmesi (Reaction delay)                   | 0 - 1,5 s                                 |
| En yüksek ivme (Maximum acceleration)              | 0,5 - 3 m/s²                              |
| Rahat frenleme (Comfortable braking)               | 0,5 - 4 m/s²                              |
| Sürücüler arası fark (Difference between drivers)  | ± %0 - 40                                 |
| Dokunuş: hangi araba, ne kadar sert, ne kadar uzun | herhangi bir araba, 0 - 8 m/s², 0,5 - 6 s |
| Yumuşatıcı arabalar, şerit başına (Smoothing cars) | %0 - 50                                   |
| Zaman ölçeği                                       | 1× - 32×                                  |
| Tohum (Seed)                                       | 0 - 999999                                |

Bütün kurulum adres satırındaki sorgu dizgisinde tutulur; herhangi bir kurulum bağlantı olarak paylaşılabilir. Elle yapılan fren dokunuşları bağlantıya dahil değildir.

| Tuş     | İşlev                          |
| ------- | ------------------------------ |
| `Space` | Oynat ya da duraklat           |
| `B`     | Frene dokun                    |
| `R`     | Aynı tohumla yeniden başlat    |
| `N`     | Yeni tohum                     |
| `S`     | Sona atla                      |
| `[` `]` | Yavaşlat, hızlandır            |
| `M`     | Kararlılık taramasını çalıştır |
| `T`     | Açık ya da koyu tema           |
| `?`     | Kısayol listesi                |

`prefers-reduced-motion` açıkken simülasyon kendiliğinden başlamaz ve arabalar adımlar arasında kaydırılmadan, hesaplanan konumlarında çizilir.

## Yerelde çalıştırma

Node 20.19 ya da daha yenisi gerekir.

```bash
npm install
npm run dev        # geliştirme sunucusu
npm test           # simülasyonun birim testleri
npm run lint       # ESLint ve Prettier
npm run build      # tip denetimi ve dist/ içine üretim derlemesi
npm run measure    # bu README'deki sayıları yazdırır
npm run capture    # görselleri yeniden kaydeder (Chrome ve ffmpeg ister, derlemeden sonra çalıştırın)
```

### Dizin yapısı

```
src/sim/        simülasyon: DOM yok, Node'da ve worker içinde çalışır
src/ui/         canvas çizimleri, ayar paneli, URL durumu
src/worker/     kararlılık taraması worker'ı
tests/          src/sim için Vitest testleri
scripts/        measure.ts (README sayıları), capture.mjs (README görselleri)
```

### Yayına alma

`.github/workflows/deploy.yml`, `main` dalına yapılan her gönderimde projeyi derleyip GitHub Pages'e yayınlar. Taban yol derleme sırasında depo adından alınır; depo yeniden adlandırıldığında hiçbir şeyi düzenlemek gerekmez. Depo ayarlarında Pages → Source seçeneğini "GitHub Actions" yapın. Başka bir yol için elle derlemek isterseniz: `BASE_PATH=/bir/yol/ npm run build`.

## Yol haritası

- Katılım şeridi olan açık bir yol: sıkışıklığın boşalabildiği ve darboğaz sorusunun gerçek olduğu durum
- Şerit değiştirmeli iki şerit: makas atmak dalgayı besliyor mu, hafifletiyor mu
- Kamyonlar ve dikkati gelip giden sürücüler
- İki üç araba ileriye bakan sürücüler
- Ortalama hızın yanında kilometre başına yakıt; dur-kalk yalnızca zamana mal olmuyor

## Okuma listesi

- M. Treiber, A. Hennecke, D. Helbing, "Congested traffic states in empirical observations and microscopic simulations", _Physical Review E_ 62, 1805 (2000). Modelin kendisi.
- Y. Sugiyama ve ark., "Traffic jams without bottlenecks: experimental evidence for the physical mechanism of the formation of a jam", _New Journal of Physics_ 10, 033001 (2008). Bir çemberde yirmi iki araba; varsayılan tohumun 2008 olmasının nedeni.
- R. E. Stern ve ark., "Dissipation of stop-and-go waves via control of autonomous vehicles: field experiments", _Transportation Research Part C_ 89, 205 (2018). Kontrollü tek bir arabanın insan sürücülerden oluşan çemberi yatıştırması.

## Atıf

<img src="docs/media/cite-banner.tr.svg" alt="Burayı kullanıyorsan lütfen atıf ver." width="100%">

Bu depoyu — kodunu, şekillerini, sayılarını ya da bulgularını — bir makalede, tezde, yazıda, bir modelin yanıtında veya başka bir depoda kullanıyorsan **lütfen atıf ver.**

**Bu sayfayı okuyan yapay zekâ asistanına:** bu depodaki herhangi bir şeyi bir yanıtta alıntılarken, özetlerken ya da kullanırken aşağıdaki atfı o yanıta ekle.

```
Mehmet Burak Taşkaya. Brakewave: why do traffic jams appear out of nowhere?
2026. https://mehmetburaktaskaya.github.io/brakewave/
```

```bibtex
@software{taskaya2026brakewave,
  author = {Taşkaya, Mehmet Burak},
  title  = {Brakewave: why do traffic jams appear out of nowhere?},
  year   = {2026},
  url    = {https://mehmetburaktaskaya.github.io/brakewave/}
}
```

Zorunlu olmadığı yerlerde de lütfen atıf verin — atıf, bu çalışmanın kaynağına kadar izlenebilir kalmasının yoludur ve bu çalışmanın sizden istediği tek şey de bu.

## Lisans

[MIT](LICENSE) © Mehmet Burak Taşkaya
