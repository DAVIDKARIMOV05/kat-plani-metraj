# Kat Planı Metraj, Betonarme & Malzeme Hesaplayıcı

Kat planı fotoğrafını arka plana yerleştirip 2 nokta seçerek duvar, 2B dikdörtgen/yuvarlak kolon, kiriş, döşeme, kapı ve pencere çizimi yapabilen; referans duvar üzerinden uzunluk, alan, beton hacmi, tuğla, alçı ve boya hesabı çıkaran statik web uygulaması.

## Özellikler
- **Referans Duvar Kalibrasyonu:** Bilinen bir duvar uzunluğu üzerinden otomatik ölçekleme (`cm` / `m`).
- **2 Noktalı Çizim:** 90° dik açı kilidi ve köşe yakalama (snap) desteğiyle duvar, kiriş, kapı ve pencere; 2B dikdörtgen/daire olarak kolon ve döşeme çizimi.
- **Betonarme Beton Hacmi (`m³`):**
  - **2B Dikdörtgen Kolon (`C`):** Standart `30 × 60 cm` (ayarlanabilir).
  - **2B Yuvarlak Kolon (`O`):** Standart `Ø40 cm` (ayarlanabilir, $\pi r^2 h$).
  - **Kiriş (`B`):** Standart `30 × 60 cm` (ayarlanabilir, isteğe bağlı döşeme sarkma düşümü).
  - **Döşeme (`F`):** Standart `12 cm` kalınlık (ayarlanabilir, en/boy/alan girişli).
  - Ayrı ayrı ve **Toplam Beton Hacmi** özeti.
- **Esnek Canlı Düzenleme:** Sağ panelin solunda açılan düzenleme barından her öğenin ölçüsü ve duvar/kolonların `İç - İç`, `İç - Dış`, `Dış - Dış` yüzey tipi anlık olarak güncellenebilir.
- **Tuğla, Alçı & Boya Hesabı:**
  - `10'luk (0,00361 m³)` ve `20'lik (0,016 m³)` tuğla ayrımı (`20 cm` altı duvarlarda `20'lik` tuğla korumalı); duvar üzerindeki kolonlar ve boşluklar tuğla hacminden otomatik düşülür.
  - `2,5 cm` kalınlık için `25 kg/m²` alçı; iç cephe `0,10 L/m²` ve dış cephe `0,15 L/m²` boya hesabı.
- **Dışa Aktarım:** Excel uyumlu detaylı CSV raporu (`CSV İndir` / `Özeti Kopyala`) ve çizimli plan görseli (`PNG İndir`).

## Kullanım
Herhangi bir kurulum veya sunucu gerekmez. `index.html` dosyasını tarayıcıda açabilir veya doğrudan Vercel / GitHub Pages üzerinden yayınlayabilirsiniz.
