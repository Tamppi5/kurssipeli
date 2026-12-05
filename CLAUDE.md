# Kurssipeli – ohjeet Claudelle

Offline-PWA tenttiharjoitteluun, julkaistu: https://tamppi5.github.io/kurssipeli/ (repo Tamppi5/kurssipeli, haara `main`, GitHub Pages juuresta). Käyttöliittymä ja selitykset ovat suomeksi, ja keskeiset termit englanniksi suluissa.

Jokainen kurssi on oma pelinsä omassa osoitteessaan `https://tamppi5.github.io/kurssipeli/<id>/` (id = kurssikoodi pienillä kirjaimilla, esim. `ms-c2111`), ja sen edistyminen tallentuu omalle localStorage-avaimelleen `kurssipeli.v2:<id>`. Etusivu on kurssilista. Kun käyttäjä antaa kurssikoodin ja materiaalit (vanhat tentit, kurssikirja, tehtävämonisteet), tee uusi kurssi `docs/UUSI-KURSSI.md`:n työnkululla. Kurssisivun kansio syntyy komennolla `node tools/build-sw.mjs`.

## Periaatteet

* **Peli on kurssiriippumaton.** Kaikki kurssisisältö on tiedostoissa `content/<id>.json` ja `generators/<id>.js`. Pelin koodiin (`app.js`, `lib/`) ei saa tulla kurssikohtaisia asioita. Uusi kurssi lisätään tiedoston `docs/UUSI-KURSSI.md` työnkululla, ja pohja tehdään komennolla `node tools/new-course.mjs`.
* **Oikea vastaus on aina oikein.** Kaavat tarkistetaan kurssin materiaalista, ja viitteissä käytetään sen numerointia. Jos kaavaa ei löydy, kysymys jätetään pois.
* **Vaikeat käsitteet ovat klikattavia.** Jokaisella kurssilla on `glossary`, ja uusille käsitteille lisätään merkintä sinne (sekä `stems`-vartalot automaattista linkitystä varten).
* Ei palvelinta, ei ajonaikaisia CDN-latauksia (KaTeX `vendor/katex/`, Claude SDK `vendor/anthropic/`), ei build-vaihetta. Peli toimii offline; vain valinnainen tekoälyarvio tarvitsee verkon ja käyttäjän oman API-avaimen.
* Puhelin ensin: kosketusalueet vähintään 44 px, teksti vähintään 16 px, ei vaakavieritystä 360 px leveydellä.

## Komennot

```bash
node tools/validate.mjs                  # sisältöpaketit ja sanastot
node tools/test-generators.mjs [N] [id]  # generaattorit, N toistoa per taso (oletus 1000)
node tools/build-sw.mjs                  # kurssisivut <id>/ + 404.html ja sw.js (tiedostolista, versio) ennen julkaisua
python3 -m http.server 8000              # paikallinen testaus
```

## Ennen julkaisua

1. Aja `validate.mjs` ja `test-generators.mjs`; molempien pitää mennä läpi.
2. Tarkista muutetut näkymät selaimessa 360 px leveydellä. Poista selaimesta ensin vanha service worker ja välimuisti, muuten selain näyttää vanhaa versiota.
3. Aja `node tools/build-sw.mjs`, tee commit ja push. Jos SSH-push jumittaa, käytä HTTPS:ää: `git -c credential.helper='!gh auth git-credential' push https://github.com/Tamppi5/kurssipeli.git main`.
4. Varmista Pagesin build (`gh api repos/Tamppi5/kurssipeli/pages/builds/latest`) ja julkaistu `sw.js`-versio.

## Rakenne

* `app.js`: näkymät ja pelisilmukka
* `lib/engine.js`: sessioiden kokoaminen
* `lib/learning.js`: Leitner-kertaus ja Elo
* `lib/glossary.js`: käsitteiden linkitys
* `lib/refs.js`: lähdeviittausten ("Lause 9.7") linkitys
* `lib/grader.js`: valinnainen tekoälyarvioija (Claude API selaimesta käyttäjän omalla avaimella) sekä Claude-sovellukseen kopioitavat pyynnöt `chatPrompt()` (mallitehtävän arviointi) ja `explainPrompt()` (Selitä lisää väärän vastauksen jälkeen); SDK on `vendor/anthropic/sdk.mjs` (ei esiladata offline-välimuistiin)
* Harjoitustentit: kurssipaketin kenttä `mockExams` (näkymät `#/mock` ja `#/mock/<id>` tiedostossa `app.js`); tehtävän pisteet kirjataan sen ensimmäisen aiheen itsearvioksi avaimella `m.<tentti>.<n>`
* `lib/store.js`: kurssikohtainen tallennus ja vanhan yhteisen tallennuksen siirto
* `<id>/`, `404.html`: generoituja (build-sw), älä muokkaa käsin
* `lib/render.js`: KaTeX-renderöinti
* `lib/diagram.js` ja `lib/plot.js`: SVG-kuvat
* `generators/common.js`: murtolukumatriisit, `buildChoices` ja `question`
* `tools/`: validaattori, testit, sw-build, ikonit ja uuden kurssin pohja
