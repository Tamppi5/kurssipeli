# Kurssipeli – ohjeet Claudelle

Offline-PWA tenttiharjoitteluun, julkaistu: https://tamppi5.github.io/kurssipeli/ (repo Tamppi5/kurssipeli, haara `main`, GitHub Pages juuresta). Käyttöliittymä ja selitykset ovat suomeksi, ja keskeiset termit englanniksi suluissa.

## Periaatteet

* **Peli on kurssiriippumaton.** Kaikki kurssisisältö on tiedostoissa `content/<id>.json` ja `generators/<id>.js`. Pelin koodiin (`app.js`, `lib/`) ei saa tulla kurssikohtaisia asioita. Uusi kurssi lisätään tiedoston `docs/UUSI-KURSSI.md` työnkululla, ja pohja tehdään komennolla `node tools/new-course.mjs`.
* **Oikea vastaus on aina oikein.** Kaavat tarkistetaan kurssin materiaalista, ja viitteissä käytetään sen numerointia. Jos kaavaa ei löydy, kysymys jätetään pois.
* **Vaikeat käsitteet ovat klikattavia.** Jokaisella kurssilla on `glossary`, ja uusille käsitteille lisätään merkintä sinne (sekä `stems`-vartalot automaattista linkitystä varten).
* Ei palvelinta, ei ajonaikaisia CDN-latauksia (KaTeX on kansiossa `vendor/katex/`), ei build-vaihetta.
* Puhelin ensin: kosketusalueet vähintään 44 px, teksti vähintään 16 px, ei vaakavieritystä 360 px leveydellä.

## Komennot

```bash
node tools/validate.mjs                  # sisältöpaketit ja sanastot
node tools/test-generators.mjs [N] [id]  # generaattorit, N toistoa per taso (oletus 1000)
node tools/build-sw.mjs                  # päivitä sw.js:n tiedostolista ja versio ennen julkaisua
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
* `lib/render.js`: KaTeX-renderöinti
* `lib/diagram.js` ja `lib/plot.js`: SVG-kuvat
* `generators/common.js`: murtolukumatriisit, `buildChoices` ja `question`
* `tools/`: validaattori, testit, sw-build, ikonit ja uuden kurssin pohja
