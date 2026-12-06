# E-HRANA — samostalna marketplace aplikacija

Ovo je početna full-stack verzija sajta, bez WordPressa.

## Šta radi
- Registracija i prijava kupaca i proizvođača.
- Proizvođači dodaju, menjaju i brišu svoje proizvode.
- Proizvodi se objavljuju odmah u ovoj početnoj verziji.
- Kupac može da napravi porudžbinu sa kontakt podacima i adresom.
- Proizvođač vidi porudžbine koje sadrže njegove proizvode i menja njihov status.
- Admin nalog se automatski kreira iz `.env` podešavanja.
- Admin može da pregleda porudžbine, menja statuse i prati obračun provizije.
- Podaci se čuvaju u SQLite bazi u folderu `data`.

## Pokretanje na računaru
1. Instaliraj Node.js 20 ili noviji.
2. Raspakuj ZIP.
3. U folderu projekta kopiraj `.env.example` u `.env`.
4. U `.env` promeni `SESSION_SECRET` i `ADMIN_PASSWORD`.
5. Otvori terminal u folderu i pokreni:
   ```bash
   npm install
   npm start
   ```
6. Otvori `http://localhost:3000`.

## Važno pre javnog puštanja
Ovo je MVP za testiranje. Pre stvarne prodaje potrebno je:
- uključiti HTTPS i postaviti jake tajne u hosting okruženju;
- proveriti poreske, fiskalne, potrošačke i propise o bezbednosti hrane;
- definisati ugovore, odgovornost za dostavu, reklamacije i povraćaj;
- integrisati platni servis uz ugovor trgovca i testiranje;
- definisati stvarni model isplate proizvođačima i verifikaciju identiteta;
- dodati email potvrde, reset lozinke, ograničenje pokušaja prijave i zaštitu od automatizovanih prijava;
- napraviti rezervne kopije baze i monitoring.

## Plaćanje
Trenutno je podržano samo slanje porudžbine uz plaćanje po dogovoru / pouzećem. Nema naplate karticama niti automatskih isplata. Za to su potrebni ugovor sa bankom ili platnim provajderom i posebna integracija. Ne unositi podatke platnih kartica u ovu aplikaciju.

## Uloge
- `customer` — kupuje i vidi svoje porudžbine.
- `producer` — upravlja svojim proizvodima i vidi porudžbine svojih artikala.
- `admin` — vidi sve porudžbine i osnovni obračun provizije.

Provizija je podesiva kroz `PLATFORM_FEE_PERCENT` (podrazumevano 5%). U ovoj verziji to je samo obračun, ne automatsko zadržavanje ili isplata novca.
