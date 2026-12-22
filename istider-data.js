/* Henter istidene. Brukes av både index.html (storskjerm) og telefon.html.

   Rekkefølge:
   1. Google-arket direkte (ferskest).
   2. Reservekopien i nettleseren, hvis den er under RESERVE_MAKS_ALDER gammel.
   3. data/schedule.csv i repoet, som en GitHub Action henter noen ganger i døgnet.
   4. Reservekopien uansett alder.
   Hele arket lagres, så skjermen finner riktig dag også om nettet er borte over midnatt. */
const ARK_URL = "https://docs.google.com/spreadsheets/d/1u-Uobmn4ogPwt9qcqFG272O6tlxlRR_oZ2cjh2VpCYo/export?format=csv&gid=1742117620";
const REPO_CSV_URL = "data/schedule.csv";
const RESERVE_NOKKEL = "istider-reserve";
const RESERVE_MAKS_ALDER = 12 * 60 * 60 * 1000;   // 12 timer
const HENT_TIDSFRIST = 15 * 1000;                 // gi opp et tregt nett etter 15 sek

let reserveIMinnet = null;   // brukes også når localStorage er sperret

// Avviser innloggings- og feilsider, så de aldri erstatter gode istider
function erIstider(tekst) {
  return !/<html|<!doctype/i.test(tekst.slice(0, 500)) && /(^|\n)"?uke\s+\d+/i.test(tekst);
}

async function hentTekst(url) {
  const avbryt = new AbortController();
  const frist = setTimeout(() => avbryt.abort(), HENT_TIDSFRIST);
  try {
    const res = await fetch(url + (url.includes("?") ? "&" : "?") + "t=" + Date.now(),
      { cache: "no-store", signal: avbryt.signal });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const tekst = await res.text();
    if (!erIstider(tekst)) throw new Error("svaret er ikke istider");
    return tekst;
  } finally {
    clearTimeout(frist);
  }
}

function lesReserve() {
  if (reserveIMinnet) return reserveIMinnet;
  try {
    const r = JSON.parse(localStorage.getItem(RESERVE_NOKKEL));
    if (r && erIstider(r.tekst) && r.hentet) reserveIMinnet = r;
  } catch (e) { /* ingen brukbar reservekopi */ }
  return reserveIMinnet;
}

function lagreReserve(tekst) {
  reserveIMinnet = { tekst, hentet: Date.now() };
  try { localStorage.setItem(RESERVE_NOKKEL, JSON.stringify(reserveIMinnet)); } catch (e) { /* kun i minnet */ }
}

/* { tekst, hentet, direkte }: hentet er når dataene sist kom fra regnearket,
   eller null når de kommer fra repoet (da er tidspunktet ukjent). */
async function hentIstider() {
  try {
    const tekst = await hentTekst(ARK_URL);
    lagreReserve(tekst);
    return { tekst, hentet: new Date(reserveIMinnet.hentet), direkte: true };
  } catch (e) {
    console.warn("Google-arket:", e);
  }
  const reserve = lesReserve();
  const fraReserve = () => ({ tekst: reserve.tekst, hentet: new Date(reserve.hentet), direkte: false });
  if (reserve && Date.now() - reserve.hentet < RESERVE_MAKS_ALDER) return fraReserve();
  try {
    return { tekst: await hentTekst(REPO_CSV_URL), hentet: null, direkte: false };
  } catch (e) {
    console.warn("data/schedule.csv:", e);
  }
  if (reserve) return fraReserve();
  throw new Error("Får ikke hentet istidene. Sjekk nettet.");
}

/* Teksten nederst på siden: når istidene sist ble hentet fra regnearket. */
function oppdatertTekst(kilde) {
  if (!kilde.hentet) return "⚠ Ingen kontakt med regnearket – viser reservekopi";
  const h = kilde.hentet, to = n => String(n).padStart(2, "0");
  const dato = h.toDateString() === new Date().toDateString() ? "" : `${h.getDate()}/${h.getMonth() + 1} kl. `;
  return (kilde.direkte ? "" : "⚠ Ingen kontakt med regnearket – ") +
    (kilde.direkte ? "Sist oppdatert " : "sist oppdatert ") + dato + to(h.getHours()) + ":" + to(h.getMinutes());
}

/* Dagsbeskjed i Fra-kolonnen i stedet for klokkeslett, f.eks. "Juleferie - Stengt". */
function erStengtBeskjed(fra) {
  return /ferie|stengt/i.test(fra);
}
