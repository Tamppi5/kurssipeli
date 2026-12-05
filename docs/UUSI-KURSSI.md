# Uuden kurssin lisääminen

Peli on kurssiriippumaton: pelin koodi (`app.js`, `lib/`) ei tiedä mitään yksittäisestä kurssista. Kurssi koostuu kahdesta tiedostosta:

| Tiedosto | Sisältö |
|---|---|
| `content/<id>.json` | aiheet, käsitesanasto (klikattavat käsitteet), käsitekysymykset |
| `generators/<id>.js` | laskutehtävägeneraattorit, jotka tuottavat loputtomasti uusia tehtäviä |

Jokainen kurssi on oma pelinsä: sillä on oma osoite kurssikoodilla, esimerkiksi `https://tamppi5.github.io/kurssipeli/ms-c2111/`, oma aloitusnäytön kuvake ja oma edistymisensä. Edistyminen tallentuu laitteelle avaimella `kurssipeli.v2:<id>`, eivätkä kurssit näe toistensa tietoja. Pelin etusivu listaa kaikki kurssit. Kurssisivun (`<id>/index.html` ja `<id>/manifest.webmanifest`) tekee `node tools/build-sw.mjs` automaattisesti `content/index.json`:n perusteella, joten niitä ei kirjoiteta käsin. Isoilla kirjaimilla kirjoitettu osoite (`.../kurssipeli/MS-C2111`) ohjautuu oikeaan kansioon.

## Nopein tapa: anna Clauden tehdä se

Lähtötiedoiksi riittävät **kurssikoodi**, **kurssikirja tai luentomoniste**, **harjoitus- ja tehtävämonisteet** sekä **vanhat tentit** (PDF:t). Kopioi ne yhteen kansioon pelin kansion ulkopuolelle, koska materiaaleja ei julkaista. Avaa sitten Claude Code ja anna sille tämä pyyntö:

> Tee kurssipeliin uusi kurssi **[KOODI Nimi]**. Materiaalit ovat kansiossa **[polku]**: kurssikirja **[tiedosto]**, tehtävämonisteet **[tiedostot]** ja vanhat tentit **[tiedostot]**. Tentti kattaa **[luvut]**. Noudata tiedoston `docs/UUSI-KURSSI.md` työnkulkua ja `CLAUDE.md`:n sääntöjä. Tee ensin lyhyt suunnitelma: aiheet, tenttien toistuvat tehtävätyypit ja niistä tehtävät generaattorit. Odota hyväksyntääni.

Valmis peli löytyy julkaisun jälkeen osoitteesta `https://tamppi5.github.io/kurssipeli/<kurssikoodi pienillä kirjaimilla>/`.

Claude lukee tämän tiedoston ja projektin `CLAUDE.md`:n automaattisesti, joten sen ei tarvitse arvata rakennetta.

## Työnkulku (vaihe vaiheelta)

1. **Pohja.** Aja:
   ```bash
   node tools/new-course.mjs <id> <KOODI> "<Nimi>" "<Lähdemateriaali>"
   ```
   Komento luo sisältöpaketin ja generaattoritiedoston, jotka läpäisevät testit heti, ja lisää kurssin `content/index.json`:iin.

2. **Lue materiaali.** Tekstimuotoisista PDF:istä teksti saadaan irti `pypdf`:llä tai macOS:ssä ilman asennuksia PDFKitillä (Swift-skripti, joka tulostaa `PDFDocument(url:).page(at:).string` sivu kerrallaan). Skannatut PDF:t (vanhat tentit) luetaan sivu kerrallaan kuvina. Kirjaa jokaisen luvun määritelmät, lauseet ja kaavat **materiaalin omalla numeroinnilla** (esim. "Lause 2.14").

3. **Aiheet.** Yleensä yksi aihe vastaa yhtä lukua. Pelissä jokainen aihe on maailma, jossa on 5 tasoa ja loppuvastus.

4. **Analysoi vanhat tentit ensin.** Tee taulukko: tentti, tehtävä, tehtävätyyppi, pisteet. Toistuvat tehtävätyypit ovat tärkein sisältö. Esimerkiksi MS-C2111:ssä matriisien tunnistus ja teho-osaston jonomalli toistuivat kahdessa tentissä kolmesta.

5. **Generaattorit** (`generators/<id>.js`) toistuville laskutehtäville, tärkeimmät ensin:
   * Laske tarkasti murtoluvuilla (`Fraction`). Desimaaleja käytetään vain eksponentti- ja logaritmilausekkeissa, ja ne kirjoitetaan pilkulla (`0{,}5`).
   * Valitse parametrit niin, että luvut ovat siistejä. Tarvittaessa rakenna ensin vastaus ja vasta sitten tehtävä.
   * Väärät vaihtoehdot lasketaan tyypillisistä virheistä, ja jokaisen `why` nimeää virheen. Anna vähintään 4–5 virhettä, koska `buildChoices` karsii päällekkäiset.
   * Vaikeus 1–5: (1) määritelmät, (2) lauseiden ehdot, (3) yksivaiheinen lasku, (4) monivaiheinen lasku, (5) tenttitason ansa.
   * Lisää `oracle`-tiedot, jos vastauksen voi tarkistaa toisella menetelmällä (iterointi, simulointi, liukuluvut), ja vastaava tarkistus `tools/test-generators.mjs`:n `oracles`-olioon.
   * Lisää käsin laskettuja tapauksia (`eq(...)`) materiaalin esimerkeistä ja vanhojen tenttien vastauksista.

6. **Käsitekysymykset** (`questions`): 8–15 kysymystä aihetta kohden. Kirjoita määritelmistä, lauseiden ehdoista ja "mikä väite pitää paikkansa" -kysymyksistä. Tee lisäksi tarinatehtäviä vanhojen tenttien tyyliin.

7. **Käsitesanasto** (`glossary`): 30–50 keskeistä käsitettä. Jokaisella käsitteellä:
   * `term`: suomenkielinen nimi
   * `en`: englanninkielinen nimi
   * `def`: lyhyt määritelmä, kaavat KaTeXilla
   * `ref`: viite materiaaliin
   * `topic`: aihe, jota harjoitellaan
   * `stems`: sanan **vartalot**, joista käsite tunnistetaan tekstistä

   Vartalo kattaa taivutusmuodot: esimerkiksi `"tasapainojakaum"` linkittää sanat *tasapainojakauma*, *tasapainojakauman* ja *tasapainojakaumaa*. Vältä vartaloita, jotka osuvat arkisiin sanoihin. Tarvittaessa käsitteen voi merkitä käsin: `[[tunniste]]` tai `[[tunniste|näkyvä teksti]]`. Validaattori varoittaa käsitteistä, jotka eivät linkity mihinkään.

   **Lähdeviittaukset** (`refs`, valinnainen): kun pakan teksteissä viitataan lähteeseen ("Lause 9.7", "Lauseet 9.7 ja 9.9", "Esimerkki 12.9", "Luku 8.2"), kirjoita jokaisesta viitatusta kohdasta oma lyhyt tiivistelmä omin sanoin ja sivunumero. Jos lähteessä lauseet, esimerkit ym. jakavat saman numeroinnin (moniste), avain on pelkkä numero; jos jokaisella lajilla on oma numerointinsa (esim. Shumway & Stoffer: Definition 3.7 ≠ Property 3.7), avain on `"Määritelmä 3.7"`, `"Ominaisuus 3.7"`, `"Esimerkki 3.7"` tai `"Taulukko 3.1"`. Esimerkki: `"9.7": {"kind": "Lause", "title": "...", "en": "...", "text": "...", "page": 92, "topic": "t9"}`, luvuille `"§8.2": {"kind": "Luku", "title": "...", "page": 78}`. Viittaukset muuttuvat klikattaviksi automaattisesti, ja kertaussivulle tulee aiheen lauseet. Aja validaattori: se listaa viittaukset, joilta tiivistelmä puuttuu. Älä kopioi lähteen tekstiä sanatarkasti, koska sivusto on julkinen. Kirjan lyhyt nimi sivunumeron edessä tulee kentästä `sourceShort` (esim. "Moniste" tai "Kirja").

8. **Tenttiennuste** (`exam`): kirjoita tentin maksimipisteet (`maxPoints`), arvosanojen 1–5 alarajat (`grades`) sekä aiheiden painot (`weights`). Painot ovat vaiheen 4 tenttianalyysistä saadut keskimääräiset pisteet aihetta kohden, ja niiden summa on `maxPoints`. Kirjaa painojen peruste kenttään `basis`. Jos tenttipäivä tiedetään, kirjoita se kenttään `date` (VVVV-KK-PP); se on oletus, jonka käyttäjä voi vaihtaa pelissä. Jos arvosanarajat eivät ole tiedossa, käytä oletusta 50/60/70/80/90 % ja kerro siitä kentässä `gradesNote`, jolloin käyttäjä voi muuttaa rajat pelissä.

9. **Kertaussivut** (`topics[].review`): jokaiselle aiheelle MAFYn tyyliin:
   * `summary`: 4–6 tiivistä virkettä keskeisistä määritelmistä ja lauseista viitteineen
   * `strategies`: 1–2 ratkaisustrategiaa (`title` + `steps`) tyypilliselle tenttitehtävälle
   * `example` tai `examples` (taulukko): mallitehtävät mieluiten vanhoista tenteistä (`title`, `source`, `prompt`, `steps` vaihe kerrallaan, `answer`, valinnaisesti `diagram`). Tee jokaisesta toistuvasta tenttitehtävästä oma mallitehtävä: jokaisella on oma Osasin-merkintä, joka vaikuttaa tenttiennusteeseen. Tekoälyarvioija käyttää mallitehtävän vaiheita arviointikohtina ja kenttää `points` maksimipisteinä (oletus 6), joten kirjoita vaiheet niin, että jokainen on pisteytettävä asia. Sanallisille tehtäville ("selitä…") aseta `"checklist": true`, jolloin `answer` näkyy otsikolla "Vastauksessa pitää mainita". Laske jokainen vaihe huolellisesti ja tarkista tulos generaattorin tai testin avulla, jos mahdollista.

9b. **Harjoitustentit** (`mockExams`): kokoa 3–4 todennäköisintä tenttiä vaiheen 4 tenttianalyysin rakenteesta (tehtävätyypit samassa järjestyksessä ja pisteytyksessä kuin oikeissa tenteissä) ja luennoitsijan vinkeistä. Älä kopioi vanhoja tehtäviä sellaisinaan, vaan vaihda lukuja, mallia tai kysymyksen näkökulmaa (esim. jakso 12 → 4). Jokaiseen tehtävään `topics` (teoriasivut), `refs` (materiaalin kohdat), alakohtien pisteet tehtävänantoon, `steps`-mallivastaus ja `answer`. Tarkista jokainen luku numeerisesti ennen julkaisua.

10. **Tarkistus:**
   ```bash
   node tools/validate.mjs
   ```
   ```bash
   node tools/test-generators.mjs 1000 <id>
   ```
   Katso uudet kysymykset selaimessa 360 px leveydellä (`python3 -m http.server 8000`). Tarkista, ettei vaakavieritystä ole ja että kuvat ovat luettavia.

11. **Ristiintarkistus toisella mallilla.** Anna pakka ja materiaali eri tekoälymallille ja pyydä ratkaisemaan jokainen kysymys itse ennen merkityn vastauksen katsomista (alkuperäisen promptin liite B).

12. **Julkaisu:**
    ```bash
    node tools/build-sw.mjs
    ```
    Sen jälkeen `git commit` ja `git push`. Puhelin näyttää ilmoituksen *Uusi sisältö saatavilla*.

## Mitä ei kannata tehdä

* Älä keksi kaavoja, joita materiaalissa ei ole. Jätä kysymys mieluummin pois.
* Älä muuta pelin koodia kurssikohtaisesti. Jos kurssi tarvitsee uuden kuvatyypin (kuten Ising-ruudukko `spins`), lisää se yleisenä `lib/plot.js`:ään, `tools/validate.mjs`:ään ja README:hen.
* Älä kirjoita kysymyksiä kirjoittajista, sivunumeroista tai muotoilusta.
