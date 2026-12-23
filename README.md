# Dart Online – licznik X01 z grą przez internet

Aplikacja webowa (PWA): działa w przeglądarce, a na telefonie i komputerze da się ją
**zainstalować jak zwykłą aplikację**. Mecz online działa bez własnego serwera –
telefony łączą się bezpośrednio (WebRTC przez darmowy serwer PeerJS).

## Profil gracza
Przy pierwszym uruchomieniu każdy tworzy swój profil: imię + zdjęcie (z aparatu lub galerii). **Bez hasła i bez logowania.**
- Zdjęcie widać w grze – także u przeciwnika w meczu online.
- Każdy skończony mecz zapisuje się w statystykach profilu: online, lokalny i **trening solo**.
- Ekran profilu (dotknij swojego imienia w menu): średnia, średnia z 1. 9 lotek, najlepsza średnia, mecze i % wygranych,
  180 / 140+ / 100+, najwyższy checkout, wygrane legi, historia ostatnich meczów. Można filtrować: Online / Lokalnie / Solo.
- Dane są zapisane **na tym urządzeniu**. Przycisk „Kopia zapasowa” zapisuje plik, a „Wczytaj kopię” przenosi profil
  np. na nowy telefon. Uwaga: wyczyszczenie danych przeglądarki/aplikacji usuwa profil.

## Inne funkcje
- **Wróć do meczu** – trwający mecz zapisuje się po każdym rzucie. Po odświeżeniu albo zamknięciu aplikacji
  w menu pojawia się „Wróć do meczu”. Host wraca z tym samym kodem pokoju, a gość łączy się ponownie sam.
- **Cofnij ostatni rzut** także na ekranie końca meczu. Cofnięty mecz znika ze statystyk (online u obu graczy)
  i zapisuje się od nowa po ponownym zakończeniu.
- **Głos sędziego** (po angielsku, przycisk 🔊 w czasie gry) – czyta wynik każdej kolejki
  i „[imię], you require X”, gdy można zamknąć lega.
- **Bilans z przeciwnikami** w profilu: mecze, legi, średnie obu graczy, serie zwycięstw.
- **Usuwanie gier** z historii (ikona kosza), z możliwością cofnięcia przez 5 sekund.
  Usunięcie działa tylko na tym urządzeniu.

## Jak grać
1. Ty: **Utwórz mecz online** → wybierz 301/501/701, liczbę legów, double out → dostajesz **kod pokoju** (np. `K7MXP`).
2. Kolega: **Dołącz do meczu** → wpisuje kod (albo klika w link z przycisku „Wyślij link zaproszenia”).
3. Każdy wpisuje **sumę swoich 3 lotek** na swoim urządzeniu – wynik od razu widać u obu.
   - szybkie przyciski: 26, 41, 45, 60, 81, 85, 100, 140, 180, 0
   - **✓ 121** – zakończenie dokładnie resztą (apka zapyta, którą lotką)
   - **↶ Cofnij** – cofa twój ostatni rzut
   - przy reszcie ≤ 170 pokazuje się podpowiedź checkoutu (np. `T20 · T20 · Bull`)
4. Na koniec: statystyki (średnia, 1. 9 lotek, 100+/140+/180, najlepszy checkout) i **Rewanż**.

Są też **Trening solo** (sam przeciwko sobie, liczy się do statystyk) i **Gra lokalna** – dwóch graczy na jednym
urządzeniu (do statystyk trafia wynik właściciela profilu).

## Jak wrzucić to do internetu (żeby kolega mógł zainstalować)
Aplikacja musi być pod adresem `https://…` (inaczej nie da się jej zainstalować).
Najprościej – **GitHub Pages** (za darmo):

1. Załóż konto na github.com → **New repository** → nazwa np. `dart-online`, *Public*.
2. **Add file → Upload files** → przeciągnij wszystkie pliki z tego folderu → *Commit*.
3. **Settings → Pages** → *Source: Deploy from a branch* → branch `main`, folder `/ (root)` → *Save*.
4. Po ~1 minucie aplikacja jest pod `https://TWOJA-NAZWA.github.io/dart-online/` – ten link wysyłasz koledze.

Alternatywa: **Netlify** (app.netlify.com/drop) – przeciągasz cały folder i dostajesz link.

## Instalacja jako aplikacja na telefonie
Po wrzuceniu do sieci aplikację instaluje się prosto ze strony. Dostaje własną ikonę i uruchamia się
na pełnym ekranie, bez paska przeglądarki, jak normalna aplikacja:
- **Android (Chrome):** otwórz link → menu ⋮ → *Zainstaluj aplikację* / *Dodaj do ekranu głównego*.
- **iPhone (Safari):** przycisk *Udostępnij* → *Do ekranu początkowego*.
- **Komputer (Chrome/Edge):** ikonka instalacji w pasku adresu albo przycisk „Zainstaluj aplikację” w menu apki.

## Test na własnym komputerze
```
python -m http.server 8765
```
i otwórz `http://localhost:8765` w dwóch kartach (jedna tworzy pokój, druga dołącza).

## Ograniczenia
- Mecz „trzyma” urządzenie, które utworzyło pokój – jeśli twórca zamknie apkę, mecz się kończy.
  Gość może się rozłączyć i wrócić tym samym kodem.
- Połączenie idzie przez publiczny serwer PeerJS; w rzadkich sieciach (np. niektóre sieci firmowe) może nie zadziałać.

## Pliki
- `index.html`, `style.css`, `app.js` – aplikacja (logika X01, checkouty, sieć)
- `manifest.webmanifest`, `sw.js`, `icon*.png`, `icon.svg` – instalacja jako aplikacja (PWA)
