import type { CollegeSummary } from "./api";

export interface CollegeResultsViewState {
  availableColleges: CollegeSummary[];
  onlyMatchesSelected: boolean;
}

/**
 * Excludes the currently selected college (by unique ID) from the search results list
 * and distinguishes "only the selected college matched" from a truly empty search.
 */
export function filterAvailableColleges(
  colleges: readonly CollegeSummary[],
  selectedCollegeId: string,
): CollegeResultsViewState {
  const normalizedSelectedId = selectedCollegeId.trim();
  const availableColleges = normalizedSelectedId
    ? colleges.filter((college) => college.id !== normalizedSelectedId)
    : [...colleges];

  const onlyMatchesSelected =
    Boolean(normalizedSelectedId) &&
    colleges.length > 0 &&
    availableColleges.length === 0 &&
    colleges.every((college) => college.id === normalizedSelectedId);

  return {
    availableColleges,
    onlyMatchesSelected,
  };
}
