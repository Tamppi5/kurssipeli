# Kurssipeli

Offline-oppimispeli yliopistokurssien tenttiharjoitteluun. Kysymykset noudattavat ajokokeen teoriakokeen mallia: monivalintoja, kuvia ja välitön palaute. Koukku tulee päivän pulmista, tähdistä ja putkista.

* **Ei palvelinta, tiliä eikä tekoälyä pelin aikana.** Kaikki sisältö on tiedostoissa.
* **Toimii offline (PWA).** Service worker tallentaa kaikki tiedostot välimuistiin, kun peli on kerran avattu.
* **Ei riippuvuuksia eikä build-vaihetta.** Tavallista JavaScriptia (ES-moduulit). KaTeX on kansiossa `vendor/katex/`.
* **Kurssit sisältöpaketteina.** Uuden kurssin voi lisätä koskematta pelin koodiin.

Mukana olevat kurssit:

| Kurssi | Käsitekysymyksiä | Generaattoreita | Aiheita |
|---|---|---|---|
| MS-C2111 Stochastic Processes | 93 | 24 | 11 |
| MS-C2128 Prediction and Time Series Analysis | 89 | 20 | 11 |

---

## 1. Käynnistys paikallisesti

Aja pelin kansiossa:

```bash
python3 -m http.server 8000
```

Avaa selaimessa <http://localhost:8000>.

### Miksi `file://` ei toimi

Jos avaat `index.html`:n suoraan (`file://`-osoite), peli näyttää vain ohjeen käynnistää palvelin. Selaimet estävät tällöin kolme asiaa, joita peli tarvitsee:

| Ominaisuus | `file://` | `http://localhost` / GitHub Pages |
|---|---|---|
| ES-moduulit (`app.js`, `lib/`, `generators/`) | ✗ estetty (CORS) | ✓ |
| Kysymystiedostojen lataus (`fetch` → `content/*.json`) | ✗ estetty | ✓ |
| Service worker eli offline-tila ja kotinäytölle asennus | ✗ ei saatavilla | ✓ |
| Edistymisen tallennus (localStorage) | (ei relevantti) | ✓ |

Käytännössä mikään pelin osa ei siis toimi `file://`-osoitteesta.

---

## 2. Julkaisu GitHub Pagesiin

1. Luo GitHubissa uusi repositorio, esimerkiksi `kurssipeli`. Se voi olla julkinen. Huomaa, että Pages julkaisee kaiken repossa olevan.
2. Siirrä tämän kansion tiedostot repoon. Joko
   * komentoriviltä:
     ```bash
     git init && git add . && git commit -m "Kurssipeli"
     ```
     ```bash
     git branch -M main && git remote add origin https://github.com/<käyttäjä>/kurssipeli.git && git push -u origin main
     ```
   * tai selaimessa: *Add file → Upload files* ja vedä kaikki tiedostot ja kansiot sivulle.
3. Avaa repossa **Settings → Pages**. Valitse *Source: Deploy from a branch*, *Branch: `main`* ja kansioksi */ (root)*, ja paina *Save*.
4. Odota minuutti. Peli on osoitteessa `https://<käyttäjä>.github.io/kurssipeli/`.
5. **Kun muutat sisältöä tai koodia**, aja ennen pushia:
   ```bash
   node tools/build-sw.mjs
   ```
   Skripti laskee tiedostoista uuden välimuistiversion. Puhelin huomaa päivityksen seuraavalla avauksella ja näyttää ilmoituksen *Uusi sisältö saatavilla → Päivitä*.

`.nojekyll` on mukana, jotta Pages julkaisee tiedostot sellaisenaan.

---

## 3. Asennus puhelimen aloitusnäytölle

Avaa pelin osoite **kerran verkossa ollessa**, jotta service worker tallentaa tiedostot. Sen jälkeen peli toimii myös lentokonetilassa.

**iPhone / iPad (Safari)**
1. Avaa osoite Safarissa.
2. Paina *Jaa*-painiketta (neliö ja nuoli ylös).
3. Valitse *Lisää Koti-valikkoon* ja paina *Lisää*.

**Android (Chrome)**
1. Avaa osoite Chromessa.
2. Avaa valikko ⋮.
3. Valitse *Asenna sovellus* tai *Lisää aloitusnäytölle*.

Jokaisella kurssilla on oma osoite (esim. `https://tamppi5.github.io/kurssipeli/ms-c2111/`) ja oma aloitusnäytön kuvake: lisää kuvake kurssin omasta osoitteesta. Edistyminen tallentuu laitteelle (localStorage) kurssikohtaisesti, avaimella `kurssipeli.v2:<id>`. Vanha yhteinen tallennus siirtyy kurssille automaattisesti, kun kurssin osoite avataan ensimmäisen kerran. Ennen puhelimen vaihtoa avaa **Asetukset → Vie JSON**. Uudessa puhelimessa valitse **Asetukset → Tuo JSON**.

---

## 4. Pelimekaniikka lyhyesti

* **Kysymys:** 4 vaihtoehtoa, joista täsmälleen yksi on oikein. Järjestys sekoitetaan joka kerta. Laskutehtävissä (`calcFirst`) vaihtoehdot ovat piilossa, kunnes painat *Näytä vaihtoehdot*.
* **Palaute heti:** tuomio, selitys valitsemasi väärän vaihtoehdon virheestä, perustelu, viite materiaaliin, *Miksi muut vaihtoehdot ovat väärin* ja *Ilmoita virheellinen kysymys*. Puhelin värisee, ja värinän voi kytkeä pois asetuksista.
* **Klikattavat käsitteet:** kysymyksissä ja selityksissä pisteviivalla alleviivatut käsitteet avaavat lyhyen määritelmän, englanninkielisen termin ja viitteen materiaaliin. Peli säilyy taustalla. MS-C2111:ssä on 43 ja MS-C2128:ssa 34 käsitettä.
* **Näppäimistö:** `1–4` valitsee vaihtoehdon. `Enter` näyttää vaihtoehdot tai jatkaa. Koeharjoituksessa `←`/`→` siirtää kysymyksestä toiseen.
* **Eteneminen:** kurssi → maailmat (aiheet) → tasot 1–5 ja loppuvastus (♛). Tasolla on 8 kysymystä ja loppuvastuksessa 10. Tähdet: 60 % = ★, 80 % = ★★, 100 % = ★★★. Seuraava taso aukeaa kahdella tähdellä. Asetuksista voi avata kaikki tasot.
* **Vaikeus 1–5:** (1) määritelmät, (2) lauseiden ehdot, (3) yksivaiheiset laskut, (4) monivaiheiset laskut, (5) tenttitason ansat. Vanhat 1–3-tasoiset pakat muunnetaan automaattisesti (1→1, 2→3, 3→5).
* **Loppuvastus** sekoittaa kaikkia siihen asti avattuja aiheita, painottaen nykyistä aihetta. Kysymykset ovat vaikeustasoilla 3–5.
* **Päivän pulma:** kolme viiden kysymyksen sarjaa (Helppo / Keskitaso / Vaikea). Siemenluku tulee paikallisesta päivämäärästä, joten sarja on kaikille sama ja vaihtuu keskiyöllä. Päiväputki kasvaa jokaisena päivänä, jona pelaat ainakin yhden sarjan.
* **Haaste:** loputon sarja. Jokaisella aiheella on Elo-luokitus (alku 1000, K = 32). Kysymyksen vaikeusluku on 700 + 150 · taso, ja peli valitsee kysymyksiä 50–150 pistettä luokituksesi yläpuolelta.
* **Koeharjoitus:** 20 kysymystä koko kurssista ja aikaa 2 min/kysymys (40 min). Palaute tulee vasta lopussa aiheittaisen erittelyn kanssa.
* **Kertaus (Leitner):** väärin mennyt kysymys palaa saman tason lopussa (uusinta ei vaikuta tähtiin). Sen jälkeen se palaa 1, 3, 7 ja 16 päivän päästä. Uuden tason kysymyksistä noin 30 % on muiden aiheiden erääntyneitä kertauksia. Laskutehtävä palaa kertauksessa samana tehtävätyyppinä mutta uusilla luvuilla.
* **Tenttiennuste:** *Osaaminen → Tenttiennuste* näyttää edistymiskäyrän arvosanavyöhykkeineen, nykyisen arvion pisteinä ja arvosanana vaihteluväleineen, suunnan tenttipäivään (kun tenttipäivä on asetettu) ja aiheet järjestettynä sen mukaan, mistä on eniten pisteitä saatavilla. Arvio lasketaan aiheiden luokituksista tenttitason kysymyksiä vastaan, ja siitä vähennetään arvausosuus. Aiheiden painot tulevat kurssipaketin `exam`-kentästä (MS-C2111: kuuden vanhan tentin pistejakauma). Arvosanarajat voi muuttaa näkymässä.
* **Kertaussivut:** maailmakartan *📘 Teoria* -napista avautuu aiheen tiivistelmä, ratkaisustrategia ja mallitehtävä vanhasta tentistä. Ratkaisu avautuu vaihe kerrallaan. Mallitehtävän alla voi merkitä *Osasin / Osittain / En osannut*: merkintä päivittää aiheen luokitusta kuin tason 5 vastaus, ja kolme viimeisintä itsearviota painavat tenttiennusteessa suoraan (p = (3·p_Elo + 2·Σ arviot) / (3 + 2·määrä)). Saman päivän uusi merkintä korvaa edellisen.
* **Selitä lisää (ilman API-avainta):** väärän vastauksen jälkeen ja tulossivun "Väärin menneet" -listassa on nappi "💬 Selitä lisää". Se kopioi leikepöydälle pyynnön Claude-sovellukseen: kysymys, kaikki vaihtoehdot, valittu vaihtoehto ja sen palaute, oikea vastaus, pelin selitys sekä kysymyksen viittaamat kirjan kohdat refs-kentästä (laji, numero, otsikko, sivu, sisältö). Claudea pyydetään selittämään ajatusvirhe ja antamaan samantyyppinen harjoitustehtävä; jatkokysymykset käydään sovelluksessa. Pyynnön muodostaa `explainPrompt()` tiedostossa `lib/grader.js`.
* **Harjoitustentit:** kurssipaketin kenttä `mockExams = { intro, exams: [{ id, title, description, tasks: [...] }] }`. Tehtävällä on `title`, `points` (oletus 6), `topics` (aiheet, joiden teoriasivuille linkitetään; pisteet kirjataan ensimmäiseen aiheeseen), `refs` (refs-avaimet, näkyvät klikattavina), `prompt`, `steps`, `answer` ja valinnainen `checklist`. Näkymä `#/mock` listaa tentit ja `#/mock/<id>` näyttää tehtävät, vaiheittain avautuvan mallivastauksen ja pisteiden kirjauksen (itse, Claude-sovelluksella tai API-avaimella). Kirjatut pisteet lasketaan osaamiseen ja tenttiennusteeseen, ja tentin summasta näytetään arvosana. Kummassakin kurssissa on neljä harjoitustenttiä: MS-C2111:ssä kuuden vanhan tentin rakenteesta, MS-C2128:ssa neljän vanhan tentin rakenteesta ja luennoitsijan tenttivinkistä.
* **Arviointi Claude-sovelluksessa (ilman API-avainta):** jokaisen mallitehtävän alla on nappi "📋 Kopioi arviointipyyntö". Se kopioi leikepöydälle saman arviointiohjeen kuin tekoälyarvioija (tehtävä, mallivastauksen vaiheet, maksimipisteet, tentin säännöt, vastausmuoto). Käyttäjä liittää sen Claude-sovellukseen kuvan kanssa, ja saamansa pisteet hän kirjaa "Kirjaa pisteet" -kentällä, jolloin ne lasketaan kuten tekoälyarvio. Pyynnön muodostaa `chatPrompt()` tiedostossa `lib/grader.js`; SDK:ta ei ladata.
* **Tekoälyarvioija (valinnainen, vaatii verkon):** kertaussivun mallitehtävässä voi kuvata paperiratkaisun tai kirjoittaa vastauksen, ja Claude (`claude-opus-5-5`, adaptiivinen ajattelu, effort `high`) antaa tenttipisteet (oletus 6 p, mallitehtävän kenttä `points`) ja palautteen arviointikohdittain. Pisteiden osuus kirjataan mallitehtävän itsearvioksi, joten se vaikuttaa osaamiseen ja tenttiennusteeseen. Kutsu tehdään suoraan selaimesta Anthropicin virallisella TypeScript-SDK:lla (`vendor/anthropic/sdk.mjs`, niputettu esbuildilla, ladataan vasta käytettäessä) käyttäjän omalla API-avaimella, joka tallennetaan vain laitteelle (`localStorage['kurssipeli.apikey']`) eikä päädy vietyyn JSON-tiedostoon. Kieltäytymisille on palvelinpuolen varamalli (`fallbacks: "default"`). Muu peli toimii edelleen täysin offline.
* **Osaamiskartta:** osaamisprosentti = 50 % kertauslaatikoista + 50 % luokituksesta, kerrottuna kattavuudella (8 eri kysymystä aiheesta = täysi). Kartasta näet heikoimmat aiheet ja pääset harjoittelemaan niitä suoraan. Lisäksi näet vastaukset päivittäin, tarkkuuden aiheittain ja yleisimmät virhetyypit (väärien vaihtoehtojen `tag`-tunnisteista).

---

## 5. Testit ja validointi

```bash
node tools/test-generators.mjs
```

Ajaa jokaisen generaattorin 1000 kertaa jokaisella vaikeustasolla 1–5 ja tarkistaa, että:

* vaihtoehtoja on 4 ja täsmälleen yksi on oikein
* vaihtoehdot eroavat toisistaan
* luvut ovat äärellisiä ja todennäköisyydet välillä [0, 1]
* jokaisella väärällä vaihtoehdolla on selitys
* KaTeX jäsentää jokaisen kaavan
* sama siemen tuottaa saman kysymyksen

Lisäksi testi tarkistaa oikean vastauksen **riippumattomasti**: generaattorit laskevat tarkasti murtoluvuilla, ja testi laskee saman tuloksen eri menetelmällä (liukuluvut, iterointi, ψ-painot) ja vertaa. Mukana on myös käsin laskettuja tapauksia monisteen ja kirjan esimerkeistä (esim. Esimerkki 4.8 ruletti, Kuva 7.1, Esimerkki 9.5, S&S Esimerkit 3.4, 3.5, 3.14 ja 3.16) sekä vanhoista tenteistä (teho-osasto, keräilykortit, tappipeli, epidemia). Koko ajo kestää muutamia minuutteja. Valinnainen argumentti muuttaa toistojen määrän: `node tools/test-generators.mjs 200`.

```bash
node tools/validate.mjs
```

Tarkistaa sisältöpaketit: täsmälleen yksi oikea vaihtoehto, ei päällekkäisiä vaihtoehtoja, `$`-merkkejä parillinen määrä, KaTeX jäsentää jokaisen kaavan, aiheviittaukset ovat olemassa, `level` on 1–5, väärillä vaihtoehdoilla on `why`, sekä kaavioiden ja kuvaajien rakenne. Lisäksi se varmistaa, että `generators`-listan tunnisteet on rekisteröity.

`npm test` ajaa molemmat. Node 18 tai uudempi riittää, eikä `npm install`ia tarvita.

---

## 6. Uuden kurssin lisääminen

Koko työnkulku ja valmis pyyntö Claudelle ovat tiedostossa [`docs/UUSI-KURSSI.md`](docs/UUSI-KURSSI.md). Pohja syntyy yhdellä komennolla:

```bash
node tools/new-course.mjs ms-a0503 MS-A0503 "Kurssin nimi" "Lähdemateriaali"
```

### 6.1 Sisältöpaketti `content/<kurssi>.json`

Lisää kurssi tiedostoon `content/index.json`:

```json
{"id": "ms-c9999", "code": "MS-C9999", "title": "Kurssin nimi", "file": "ms-c9999.json"}
```

Paketin muoto:

```json
{
  "id": "ms-c9999",
  "title": "Kurssin nimi",
  "code": "MS-C9999",
  "source": "Kirjoittaja: Materiaali",
  "topics": [{"id": "t1", "name": "Aihe", "ref": "Luku 1"}],
  "generators": ["oma-generaattori"],
  "questions": [
    {
      "id": "t1-01", "topic": "t1", "level": 3,
      "prompt": "Teksti, jossa matematiikka $\\pi P=\\pi$ ja omalla rivillään $$P=\\begin{pmatrix}0&1\\\\1&0\\end{pmatrix}$$",
      "calcFirst": true,
      "choices": [
        {"t": "oikea", "ok": true, "why": ""},
        {"t": "väärä", "ok": false, "why": "mikä virhe johtaa tähän", "tag": "transpose"}
      ],
      "explain": "perustelu oikealle vastaukselle",
      "ref": "Lause 2.14",
      "diagram": {"layout": "circle", "nodes": ["1", "2"], "edges": [["1", "2", "1/2"], ["2", "2", "1"]]},
      "plot": {"type": "acf", "values": [0.5, 0.25], "bounds": 0.2}
    }
  ]
}
```

* `glossary` (valinnainen, suositeltava): klikattavat käsitteet muodossa `"tunniste": {"term", "en", "def", "ref", "topic", "stems"}`. Teksteissä sana linkittyy, kun se alkaa jollakin `stems`-vartalolla (esim. `"tasapainojakaum"`), tai käsin merkinnällä `[[tunniste]]` / `[[tunniste|teksti]]`. Klikkaus avaa selityksen alapaneeliin, ja kaikki käsitteet ovat listana näkymässä *Osaaminen → Käsitteet*.
* `refs` (valinnainen): lähteen lauseet, esimerkit ja luvut, avaimena numero (`"9.7"`) tai luvuilla `"§8.2"`: `{"kind", "title", "en", "text", "page", "topic"}`. Teksteissä "Lause 9.7", "Lauseet 9.7 ja 9.9", "Luku 8.2" ja niiden taivutusmuodot linkittyvät automaattisesti alapaneeliin, jossa on tiivistelmä ja sivunumero. Kaikki kohdat ovat listana näkymässä *Osaaminen → Lauseet ja luvut*, ja kertaussivulla on aiheen lauseet. `sourceShort` antaa sivunumeron eteen lähteen lyhyen nimen.
* `exam` (valinnainen, suositeltava): `{"date": "2026-12-08", "maxPoints": 24, "grades": [12, 14.4, 16.8, 19.2, 21.6], "weights": {"t1": 6, ...}, "basis": "…", "gradesNote": "…"}`. Painojen summa on `maxPoints`. `date` on oletustenttipäivä, jonka käyttäjän oma valinta ohittaa.
* `topics[].review` (valinnainen): `{"summary": [...], "strategies": [{"title", "steps": [...]}], "example": {"source", "prompt", "steps": [...], "answer", "diagram"}}`.
* `level` on 1–5. Jos pakan suurin taso on 3, se tulkitaan vanhaksi 1–3-asteikoksi (voit pakottaa kentällä `"levelScale": 3` tai `5`).
* `tag` (valinnainen) on virhetyypin tunniste tilastoja varten.
* `diagram`: `layout` on `"circle"` tai `"line"`, ja `edges` ovat muotoa `[lähtö, kohde, nimiö]`. Silmukat (lähtö = kohde) piirretään silmukoina, ja kaksisuuntaiset nuolet kaarretaan eri puolille.
* `plot` voi olla yksi kuvaaja tai taulukko kuvaajia:
  * `{"type": "acf" | "pacf", "values": [...], "bounds": 0.2, "start": 1}`: pylväät viiveillä `start, start+1, …` (oletus 1).
  * `{"type": "series", "values": [...]}`: aikasarja.
  * `{"type": "timeline", "T": 3, "points": [0.4, 1.7], "marks": [{"x": 1, "label": "s"}]}`: Poisson-prosessin aikajana.
  * `{"type": "spins", "grid": [[1, -1], [-1, 1]], "mark": [0, 1]}`: Ising-mallin spinruudukko, korostettuna solmu `mark` (rivi, sarake).
* Matematiikka kirjoitetaan KaTeXilla: `$...$` tekstin seassa ja `$$...$$` omalla rivillä. Desimaalipilkku kirjoitetaan `0{,}5`.

Sisältöpaketin voi tuottaa tekoälyllä erillisen promptin liitteen A ohjeella, ja se kannattaa aina tarkistaa *toisella* mallilla liitteen B ohjeella.

### 6.2 Generaattorit `generators/<kurssi>.js`

Tiedosto vie (export) taulukon `generators` ja olion `errorLabels`:

```js
import { F, withRetry, buildChoices, fopt, question } from './common.js';

const oma = withRetry((rng, level) => {
  const p = F(rng.int(1, 3), 4);            // tarkka murtoluku
  const wrongs = [
    fopt(p.mul(2), 'Kerroit kahdella, koska …', 'oma-virhe'),
    // … vähintään 3 erilaista tyypillistä virhettä, mieluummin enemmän
  ];
  return question({
    topic: 't1', level,
    prompt: `Laske … $p=${p.tex()}$`,
    choices: buildChoices(rng, fopt(p), wrongs, 'prob'),
    explain: 'Lauseen X mukaan …', ref: 'Lause X',
  });
});

export const generators = [{ id: 'oma-generaattori', topic: 't1', title: 'Oma', generate: oma }];
export const errorLabels = { 'oma-virhe': 'Kuvaava nimi virheelle' };
```

* `generate(rng, level)` saa siemenellisen satunnaislukugeneraattorin (`rng.int`, `rng.pick`, `rng.shuffle`, `rng.chance`), joten päivän pulma on toistettava.
* `buildChoices` hylkää väärät vaihtoehdot, jotka osuvat oikeaan vastaukseen, toiseen vaihtoehtoon tai (tyypillä `'prob'`) välin [0, 1] ulkopuolelle. Jos erillisiä vaihtoehtoja ei jää kolmea, se heittää `Retry`-poikkeuksen, ja `withRetry` arpoo uudet parametrit.
* `generators/common.js` sisältää matriisilaskennan murtoluvuilla, yhtälöryhmän ratkaisun, tasapainojakaumat, graafialgoritmit sekä LaTeX-apufunktiot.
* Lisää generaattorin tunniste sisältöpaketin `generators`-listaan.

Aja lopuksi `node tools/validate.mjs`, `node tools/test-generators.mjs` ja `node tools/build-sw.mjs`.

---

## 7. Tiedostot

```
index.html  app.js  styles.css  manifest.webmanifest  sw.js (generoitu)
lib/        render.js (KaTeX) · diagram.js · plot.js · store.js · learning.js (Leitner, Elo) · engine.js (sessiot) · rng.js · mathtext.js
generators/ fraction.js · common.js · ms-c2111.js · ms-c2128.js
content/    index.json · ms-c2111.json · ms-c2128.json
vendor/katex/  KaTeX 0.19.1 (MIT), vain woff2-fontit
icons/      kuvakkeet (tools/make-icons.mjs piirtää ne)
tools/      validate.mjs · test-generators.mjs · build-sw.mjs · make-icons.mjs
```

---

## 8. Huomioita sisällöstä

* **Viitteet.** MS-C2111:n viitteet (Lause, Esimerkki, kaava) ovat monisteen *Leskelä & Peltola, Lectures on Stochastic processes* (26.11.2025) numeroinnin mukaisia. MS-C2128:n viitteet ovat kurssikirjan *Shumway & Stoffer, Time Series Analysis and Its Applications*, **5. painos** (2025), numeroinnin ja sivujen mukaisia. Kirjassa määritelmillä, ominaisuuksilla (Property) ja esimerkeillä on omat numerointinsa, joten viittausavaimet ovat muotoa "Määritelmä 3.7" ja "Ominaisuus 3.7". MS-C2128:n tenttipainot perustuvat neljään vanhaan tenttiin (12/2024, kuvan tentti, 2/2026 ja 4/2026) ja luennoitsijan tenttivinkkiin 4.12.2026 (Yule–Walker-yhtälöt sekä kausittaiset ARMA-mallit s. 158–160 ja Taulukko 3.2, aiheet t9 ja t11). Jokainen tenttitehtävä ja vinkin aihe on kertaussivulla mallivastauksena.
* **Pakat ovat Clauden kirjoittamia.** Valmista `ms-c2111.json`-pakkaa ei ollut kansiossa, joten molemmat pakat on kirjoitettu suoraan materiaalista. Generaattorit on testattu kattavasti, mutta käsitekysymykset kannattaa tarkistaa toisella mallilla (liite B) ja ilmoittaa virheet pelin *Ilmoita*-painikkeella.
* **Vanhat tentit.** MS-C2111:n kuusi tenttiä (7.12.2022, 22.2.2023, 13.12.2023, 11.12.2024, 19.2.2025 ja 10.12.2025) on käyty läpi, ja niiden toistuville tehtävätyypeille on omat generaattorit:
  * `matrix-classify`: mitkä matriisit ovat siirtymä- tai generaattorimatriiseja, ja millä on yksikäsitteinen tasapaino tai alkutilasta riippumaton raja
  * `mc-closed`: tasapainojakaumien määrä sekä raja eri alkutiloista
  * `icu-queue`: teho-osaston ja kirjaston jonomalli (generaattori, tasapaino, saapuvan asiakkaan näkemä tila, kilpailu saapumisen ja palautuksen välillä, odotusaika)
  * `branching-binom`: epidemia binomijakautuneilla jälkeläisillä ($P(X_2\ge1)$, rokotusraja, käänteistehtävä "millä $p$:llä $\eta$ on annettu") sekä geometrinen munamäärä harvennettuna
  * `tournament`: kahden pelaajan turnaus (voittojen erotus satunnaiskävelynä, "kaksi peräkkäistä voittoa" ja "$k$ voittoa enemmän")
  * `poisson`: myös todennäköisin tapahtumamäärä
  * `half-life`: puoliintumisaika, superpositio ja harvennus
  * `ising`: Ising-malli harjoituksen 12 tapaan (naapurisumma, $\pi(\sigma_v)/\pi(\sigma)$, hyväksyntä ja siirtymätodennäköisyys spinruudukosta). Pakassa on lisäksi käsitekysymyksiä Metropolis-päivityksestä, lämpötilan vaikutuksesta ja kaaospelistä.

  Lisäksi pakassa on tarinatehtäviä tenttien tyyliin (keräilykortit, tappipeli, elektronit, uraani, epäyhtenäinen ketju, lumimyrsky, kirjasto, Romeo ja Julia), ja testeissä on käsin laskettuja tapauksia tenttien vastauksista. Martingaaleja (tentti 2/2023, 4(d)) ei ole mukana, koska nykyinen moniste ei käsittele niitä. Peli ei harjoita perustelujen kirjoittamista, joten vanhoja tenttejä kannattaa laskea myös paperilla.
