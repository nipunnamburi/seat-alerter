import { describe, expect, it } from "vitest";
import { parseCinebudsReleases } from "../../lib/ott/cinebuds";

describe("Cinebuds published release cards", () => {
  it("preserves published dates, unknown dates, platforms and expected labels", () => {
    const movies = parseCinebudsReleases(`
      <article class="hx-card" data-lang="telugu" data-date="2027-01-14">
        <a href="/movies/dada/"><h3 class="hx-card__title">Dada</h3><span class="cb-badge">ZEE5</span><span>Expected</span></a>
      </article>
      <li class="hx-row" data-lang="hindi" data-date="">
        <a href="/movies/king/"><span class="hx-row__title">King</span><span class="cb-badge">Netflix</span></a>
      </li>`);
    expect(movies).toMatchObject([
      {id:"dada",releaseDate:"2027-01-14",platforms:["ZEE5"],dateCertainty:"expected",language:"Telugu"},
      {id:"king",releaseDate:null,platforms:["Netflix"],dateCertainty:"unannounced"},
    ]);
  });
  it("deduplicates cards, rejects invalid dates and ignores links outside the source", () => {
    const card = (url:string,date:string) => `<li class="hx-row" data-lang="tamil" data-date="${date}"><a href="${url}"><span class="hx-row__title">Film</span></a></li>`;
    const movies = parseCinebudsReleases(card("/movies/film/","2026-02-30")+card("/movies/film/","2026-02-30")+card("https://unrelated.example/movies/film/","2026-12-24"));
    expect(movies).toHaveLength(1);
    expect(movies[0].releaseDate).toBeNull();
    expect(movies[0].platforms).toEqual([]);
  });
});
