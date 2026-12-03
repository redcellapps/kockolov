/*
 * What a theme is, in a few sentences of our own, for the themes people search most (Search Console,
 * December 2026). Shown at the top of /tema/<slug> (the API sends it with the theme's list), in its crawler
 * copy and in its description for search engines. The questions here are the ones whose answer doesn't
 * change; the price questions every theme page answers from the day's numbers (web/src/pages/Search.tsx).
 * Facts only: ages and what's in the sets as LEGO describes them, no prices (those change every morning).
 */

export interface ThemeCopy {
  intro: string;
  faq?: { q: string; a: string }[];
}

export const THEME_COPY: Record<string, ThemeCopy> = {
  duplo: {
    intro:
      'LEGO DUPLO su velike kocke za najmlađe: dvostruko duže, šire i više od običnih LEGO kocki, pa ih mala ruka lako hvata i slaže. ' +
      'U setovima su kućice, životinje, vozići, prva slova i brojevi, ali i junaci iz crtanih filmova. ' +
      'DUPLO kocke se uklapaju sa običnim LEGO kockama, pa mogu da se kombinuju kad dete poraste.',
    faq: [
      {
        q: 'Za koji uzrast su LEGO DUPLO setovi?',
        a: 'Za decu od godinu i po do pet godina. Uzrast piše na kutiji i na stranici svakog seta: prve kocke i životinje su od 18 meseci, a veći vozovi i kuće od 2 ili 3 godine.',
      },
    ],
  },
  minecraft: {
    intro:
      'LEGO Minecraft pravi od kocki svet popularne igre: biome, rudnike, sela i kuće, sa likovima Steve i Alex, kriperima i zombijima. ' +
      'Većina setova je za decu od 7 ili 8 godina.',
    faq: [
      {
        q: 'Za koji uzrast su LEGO Minecraft setovi?',
        a: 'Većina je za decu od 7 ili 8 godina naviše. Ima i nekoliko velikih modela za izlaganje, namenjenih odraslima (18+). Uzrast piše na stranici svakog seta.',
      },
    ],
  },
  friends: {
    intro:
      'LEGO Friends prati grupu prijatelja iz izmišljenog grada Heartlake City: kuće, škole, kafiće, veterinarske stanice, kampere i puno ljubimaca. ' +
      'Umesto klasičnih minifigura, setovi imaju veće mini-lutke. Namenjeni su uglavnom deci od 4 do 12 godina.',
    faq: [
      {
        q: 'Po čemu se LEGO Friends razlikuje od LEGO City?',
        a: 'Obe teme su gradovi u malom, ali Friends prati iste junake kroz priče o prijateljstvu, ima mini-lutke umesto minifigura i više boja i ukrasa. City je usmeren na vozila, vatrogasce, policiju i gradilišta.',
      },
    ],
  },
  creator: {
    intro:
      'LEGO Creator 3u1 su setovi od kojih se od istih kocki prave tri različita modela, na primer automobil, kamion i čamac, ili zmaj, riba i feniks. ' +
      'Uputstva za sva tri modela su u kutiji, pa se jedan set slaže iznova. Većina je za decu od 6 do 12 godina.',
    faq: [
      {
        q: 'Šta znači 3u1 kod LEGO Creator setova?',
        a: 'Da se od jednog seta prave tri modela, jedan po jedan, od istih kocki. Uputstva za sva tri su u kutiji i ništa ne treba dokupiti.',
      },
    ],
  },
  ninjago: {
    intro:
      'LEGO NINJAGO prati nindže Lloyda, Kaija, Jaya, Colea, Zanea i Nyu iz istoimene crtane serije, u borbama sa zmajevima, robotima i negativcima. ' +
      'U setovima su mehovi, zmajevi, hramovi i brza vozila. Većina je za decu od 6 do 14 godina.',
  },
  'star-wars': {
    intro:
      'LEGO Star Wars su brodovi, vozila i scene iz filmova i serija Ratovi zvezda: Milenijumski soko, X-wing, AT-AT, Mandalorijanac i drugi. ' +
      'Ima setova za decu od 6 godina, ali i velikih kolekcionarskih modela za odrasle iz serije Ultimate Collector Series.',
    faq: [
      {
        q: 'Da li su LEGO Star Wars setovi za decu ili za odrasle?',
        a: 'I za jedne i za druge. Većina je za decu od 6 do 12 godina, a modeli za izlaganje, kacige i Ultimate Collector Series su za odrasle (18+). Uzrast piše na stranici svakog seta.',
      },
    ],
  },
  city: {
    intro:
      'LEGO City je grad u malom: policija, vatrogasci, bolnica, gradilišta, vozovi, aerodrom i svemirski centar. ' +
      'To je jedna od najvećih LEGO tema, sa setovima za decu od 4 do 12 godina, od malih vozila do velikih stanica.',
    faq: [
      {
        q: 'Mogu li LEGO City setovi da se spajaju?',
        a: 'Mogu. Svi City setovi su u istoj razmeri i sa istim minifigurama, pa se stanice, vozila, vozovi i putevi slažu u jedan grad.',
      },
    ],
  },
  technic: {
    intro:
      'LEGO Technic su modeli sa pravim mehanizmima: zupčanicima, osovinama, oprugama i menjačima, pa točkovi, kranovi i klipovi rade kao na pravoj mašini. ' +
      'Neki imaju motore i upravljanje telefonom. Ima manjih modela za decu od 7 godina i velikih automobila i mašina za odrasle.',
    faq: [
      {
        q: 'Po čemu se LEGO Technic razlikuje od običnih LEGO setova?',
        a: 'Umesto klasičnih kocki koristi grede, osovine i zupčanike, pa se delovi modela pokreću: točkovi se okreću, kranovi dižu, klipovi rade. Slaganje je duže i zahtevnije nego kod običnih setova.',
      },
    ],
  },
  'one-piece': {
    intro:
      'LEGO One Piece su setovi po Netflixovoj igranoj seriji One Piece: brod Going Merry, plutajući restoran Baratie, cirkuski šator pirata Buggyja i druga mesta iz Luffyjevih avantura. ' +
      'Prvi setovi su izašli 2025. godine, za decu od 8 godina naviše, a Baratie je model za odrasle.',
  },
  pokemon: {
    intro:
      'LEGO Pokémon su modeli poznatih Pokemona, od Pikachua i Eeveeja do velikog modela sa Venusaurom, Charizardom i Blastoiseom, a u nekim setovima su i treneri kao minifigure. ' +
      'Tema je nova: prvi setovi su izašli 2026. godine.',
  },
};

export const themeCopy = (slug: string | undefined | null): ThemeCopy | null => (slug ? (THEME_COPY[slug] ?? null) : null);
