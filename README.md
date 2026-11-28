# Kat Planı Metraj, Kolon & Malzeme Hesaplayıcı

Kat planı fotoğrafını arka plana yerleştirip 2 nokta seçerek duvar, kolon, kapı ve pencere çizimi yapabilen; referans duvar üzerinden uzunluk, alan, hacim, tuğla, alçı ve boya hesabı çıkaran statik web uygulaması.

## Özellikler
- **Referans Duvar Kalibrasyonu:** Bilinen bir duvar uzunluğu üzerinden otomatik ölçekleme (`cm` / `m`).
- **2 Noktalı Çizim:** 90° dik açı kilidi ve köşe yakalama (snap) desteğiyle duvar, kolon, kapı ve pencere çizimi.
- **Esnek Düzenleme:** Her duvar ve kolon için ayrı ayrı `İç - İç`, `İç - Dış`, `Dış - Dış` yüzey seçimi, uzunluk, yükseklik ve kalınlık ayarı.
- **Tuğla Hesabı:** `10'luk (0,00361 m³)` ve `20'lik (0,016 m³)` tuğla ayrımı (`20 cm` altı duvarlarda `20'lik` tuğla korumalı); kolonlar ve boşluklar tuğla hacminden otomatik düşülür.
- **Alçı & Boya Hesabı:** `2,5 cm` kalınlık için `25 kg/m²` alçı; iç cephe `0,10 L/m²` ve dış cephe `0,15 L/m²` boya hesabı.
- **Dışa Aktarım:** Excel uyumlu detaylı CSV raporu (`CSV İndir` / `Özeti Kopyala`) ve çizimli plan görseli (`PNG İndir`).

## Kullanım
Herhangi bir kurulum veya sunucu gerekmez. `index.html` dosyasını tarayıcıda açabilir veya doğrudan Vercel / GitHub Pages üzerinden yayınlayabilirsiniz.
