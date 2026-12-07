import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CollegeSummary } from "./api";
import { filterAvailableColleges } from "./colleges";

const BPIT: CollegeSummary = {
  id: "col_bpit",
  name: "Bhagwan Parshuram Institute of Technology",
  slug: "bpit",
  shortName: "BPIT",
  university: "Guru Gobind Singh Indraprastha University (GGSIPU / IPU)",
  city: "New Delhi",
  state: "Delhi",
  logoUrl: null,
};

const MAIT: CollegeSummary = {
  id: "col_mait",
  name: "Maharaja Agrasen Institute of Technology",
  slug: "mait",
  shortName: "MAIT",
  university: "Guru Gobind Singh Indraprastha University (GGSIPU / IPU)",
  city: "New Delhi",
  state: "Delhi",
  logoUrl: null,
};

const DTU: CollegeSummary = {
  id: "col_dtu",
  name: "Delhi Technological University",
  slug: "dtu",
  shortName: "DTU",
  university: "Delhi Technological University",
  city: "New Delhi",
  state: "Delhi",
  logoUrl: null,
};

void describe("filterAvailableColleges", () => {
  void it("excludes BPIT and reports onlyMatchesSelected when BPIT is selected and search is BPIT", () => {
    const result = filterAvailableColleges([BPIT], BPIT.id);
    assert.deepEqual(result.availableColleges, []);
    assert.equal(result.onlyMatchesSelected, true);
  });

  void it("excludes BPIT and reports onlyMatchesSelected when BPIT is selected and search is Bhagwan", () => {
    const result = filterAvailableColleges([BPIT], BPIT.id);
    assert.deepEqual(result.availableColleges, []);
    assert.equal(result.onlyMatchesSelected, true);
  });

  void it("excludes BPIT while keeping other Delhi colleges when BPIT is selected and search is Delhi", () => {
    const result = filterAvailableColleges([DTU, BPIT, MAIT], BPIT.id);
    assert.deepEqual(
      result.availableColleges.map((c) => c.id),
      [DTU.id, MAIT.id],
    );
    assert.equal(result.onlyMatchesSelected, false);
  });

  void it("makes BPIT available again when switching selection from BPIT to MAIT", () => {
    const initial = filterAvailableColleges([BPIT, MAIT, DTU], BPIT.id);
    assert.equal(
      initial.availableColleges.some((c) => c.id === BPIT.id),
      false,
    );

    const afterSwitch = filterAvailableColleges([BPIT, MAIT, DTU], MAIT.id);
    assert.deepEqual(
      afterSwitch.availableColleges.map((c) => c.id),
      [BPIT.id, DTU.id],
    );
    assert.equal(afterSwitch.onlyMatchesSelected, false);
  });

  void it("reports neither available colleges nor onlyMatchesSelected when search has no matches", () => {
    const result = filterAvailableColleges([], BPIT.id);
    assert.deepEqual(result.availableColleges, []);
    assert.equal(result.onlyMatchesSelected, false);
  });
});
