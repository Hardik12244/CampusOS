import type { SeedCollegeRecord } from "./colleges.types.js";

const GGSIPU = "Guru Gobind Singh Indraprastha University (GGSIPU / IPU)";
const DU = "University of Delhi (DU)";

/**
 * Initial Delhi NCR college seed dataset.
 * Official institutional email domains are never invented or hardcoded here;
 * operators may configure verified domains via environment or admin tooling.
 */
export const DELHI_COLLEGES: readonly SeedCollegeRecord[] = [
  // IPU-affiliated colleges
  {
    slug: "bpit",
    name: "Bhagwan Parshuram Institute of Technology",
    shortName: "BPIT",
    university: GGSIPU,
    city: "New Delhi",
    state: "Delhi",
    description:
      "Bhagwan Parshuram Institute of Technology (GGSIPU), Rohini, New Delhi student community on CampusOS.",
  },
  {
    slug: "mait",
    name: "Maharaja Agrasen Institute of Technology",
    shortName: "MAIT",
    university: GGSIPU,
    city: "New Delhi",
    state: "Delhi",
    description:
      "Maharaja Agrasen Institute of Technology (GGSIPU), Rohini, New Delhi engineering and management campus.",
  },
  {
    slug: "msit",
    name: "Maharaja Surajmal Institute of Technology",
    shortName: "MSIT",
    university: GGSIPU,
    city: "New Delhi",
    state: "Delhi",
    description:
      "Maharaja Surajmal Institute of Technology (GGSIPU), Janakpuri, New Delhi engineering campus.",
  },
  {
    slug: "vips",
    name: "Vivekananda Institute of Professional Studies",
    shortName: "VIPS",
    university: GGSIPU,
    city: "New Delhi",
    state: "Delhi",
    description:
      "Vivekananda Institute of Professional Studies (GGSIPU), Pitampura, New Delhi student community.",
  },
  {
    slug: "adgitm",
    name: "Dr. Akhilesh Das Gupta Institute of Technology & Management",
    shortName: "ADGITM",
    university: GGSIPU,
    city: "New Delhi",
    state: "Delhi",
    description:
      "Dr. Akhilesh Das Gupta Institute of Technology & Management (GGSIPU), Shastri Park, New Delhi.",
  },
  {
    slug: "gtbit",
    name: "Guru Tegh Bahadur Institute of Technology",
    shortName: "GTBIT",
    university: GGSIPU,
    city: "New Delhi",
    state: "Delhi",
    description:
      "Guru Tegh Bahadur Institute of Technology (GGSIPU), Rajouri Garden, New Delhi engineering institute.",
  },

  // Major Delhi universities & technical institutions
  {
    slug: "dtu",
    name: "Delhi Technological University",
    shortName: "DTU",
    university: "Delhi Technological University",
    city: "New Delhi",
    state: "Delhi",
    description:
      "Delhi Technological University, Shahbad Daulatpur, Rohini, New Delhi engineering and research university.",
  },
  {
    slug: "nsut",
    name: "Netaji Subhas University of Technology",
    shortName: "NSUT",
    university: "Netaji Subhas University of Technology",
    city: "New Delhi",
    state: "Delhi",
    description:
      "Netaji Subhas University of Technology, Dwarka, New Delhi engineering and technology university.",
  },
  {
    slug: "iiit-delhi",
    name: "Indraprastha Institute of Information Technology Delhi",
    shortName: "IIIT Delhi",
    university: "Indraprastha Institute of Information Technology Delhi",
    city: "New Delhi",
    state: "Delhi",
    description:
      "Indraprastha Institute of Information Technology Delhi (IIITD), Okhla Phase III, New Delhi.",
  },
  {
    slug: "igdtuw",
    name: "Indira Gandhi Delhi Technical University for Women",
    shortName: "IGDTUW",
    university: "Indira Gandhi Delhi Technical University for Women",
    city: "New Delhi",
    state: "Delhi",
    description: "Indira Gandhi Delhi Technical University for Women, Kashmere Gate, New Delhi.",
  },
  {
    slug: "du",
    name: "University of Delhi",
    shortName: "DU",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description:
      "University of Delhi (Delhi University), central university across North and South campuses in New Delhi.",
  },

  // Delhi University constituent colleges
  {
    slug: "hansraj-college",
    name: "Hansraj College",
    shortName: "Hansraj",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description: "Hansraj College, University of Delhi North Campus, New Delhi.",
  },
  {
    slug: "hindu-college",
    name: "Hindu College",
    shortName: "Hindu",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description: "Hindu College, University of Delhi North Campus, New Delhi.",
  },
  {
    slug: "kirori-mal-college",
    name: "Kirori Mal College",
    shortName: "KMC",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description: "Kirori Mal College, University of Delhi North Campus, New Delhi.",
  },
  {
    slug: "ramjas-college",
    name: "Ramjas College",
    shortName: "Ramjas",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description: "Ramjas College, University of Delhi North Campus, New Delhi.",
  },
  {
    slug: "sri-venkateswara-college",
    name: "Sri Venkateswara College",
    shortName: "SVC",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description: "Sri Venkateswara College, University of Delhi South Campus, New Delhi.",
  },
  {
    slug: "srcc",
    name: "Shri Ram College of Commerce",
    shortName: "SRCC",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description: "Shri Ram College of Commerce, University of Delhi North Campus, New Delhi.",
  },
  {
    slug: "miranda-house",
    name: "Miranda House",
    shortName: "Miranda House",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description: "Miranda House, University of Delhi North Campus, New Delhi.",
  },
  {
    slug: "lsr",
    name: "Lady Shri Ram College",
    shortName: "LSR",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description: "Lady Shri Ram College for Women, University of Delhi South Campus, New Delhi.",
  },
  {
    slug: "arsd-college",
    name: "Atma Ram Sanatan Dharma College",
    shortName: "ARSD",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description:
      "Atma Ram Sanatan Dharma College, University of Delhi South Campus, Dhaula Kuan, New Delhi.",
  },
  {
    slug: "dduc",
    name: "Deen Dayal Upadhyaya College",
    shortName: "DDUC",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description: "Deen Dayal Upadhyaya College, University of Delhi, Dwarka, New Delhi.",
  },
  {
    slug: "sscbs",
    name: "Shaheed Sukhdev College of Business Studies",
    shortName: "SSCBS",
    university: DU,
    city: "New Delhi",
    state: "Delhi",
    description:
      "Shaheed Sukhdev College of Business Studies, University of Delhi, Rohini, New Delhi.",
  },
];
