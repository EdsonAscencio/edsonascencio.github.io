export const person = {
  name: "Edson J. Ascencio",
  credentials: "MD",
  tagline: "Physician-epidemiologist studying how climate and cities shape infectious disease in Latin America.",
  heroVideo: null,
  links: {
    orcid: "https://orcid.org/0000-0002-8340-9236",
    linkedin: "https://www.linkedin.com/in/edson-j-ascencio/",
    github: "https://github.com/EdsonAscencio",
    email: "mailto:edson.ascencio@upch.pe",
  },
};

export const bio = [
  "Edson J. Ascencio is a physician and epidemiologist from Peru and a PhD student in Epidemiology of Microbial Diseases at the Yale School of Public Health, advised by Albert Ko. He earned his MD at Universidad Peruana Cayetano Heredia and then joined the Health Innovation Laboratory in Lima, where he leads the Peru team for SALURBAL-Climate, a study of urban health and climate across Latin American cities. He arrived at Yale in 2025 as a Fogarty Global Health Emerging Scholar.",
  "His work asks how climate and urban growth change where and when dengue and malaria spread. In Loreto, in the Peruvian Amazon, he runs community serosurveys and uses Bayesian force-of-infection models to reconstruct how dengue transmission shifted after a large malaria control campaign ended.",
];

export const education = [
  { degree: "PhD, Epidemiology of Microbial Diseases", place: "Yale School of Public Health", years: "2026 to present" },
  { degree: "Global Health Emerging Scholar (Fogarty, NIH)", place: "Yale School of Public Health", years: "2025 to 2026" },
  { degree: "MD", place: "Universidad Peruana Cayetano Heredia", years: "2017 to 2024" },
];

export const research = [
  {
    key: "amazon",
    title: "Dengue in the Amazon",
    text: "Community serosurveys in Loreto and Bayesian force-of-infection models to reconstruct how dengue transmission changed over time.",
    tags: ["Serology", "Force of infection", "Bayesian models"],
    color: "magenta",
  },
  {
    key: "cities",
    title: "Climate and urban health",
    text: "Heat, air pollution and urban growth across Latin American cities, as Peru lead for SALURBAL-Climate.",
    tags: ["Urban heat", "PM2.5", "Remote sensing"],
    color: "gold",
  },
  {
    key: "spread",
    title: "Arbovirus expansion",
    text: "How dengue moves into new communities in Peru, and which climate and mobility conditions come first.",
    tags: ["Spatio-temporal", "Surveillance", "Climate"],
    color: "teal",
  },
  {
    key: "malaria",
    title: "Malaria in the Amazon",
    text: "Spatial units, mobility and environmental monitoring for malaria prediction in the Amazon basin.",
    tags: ["Watersheds", "Mobility", "Prediction"],
    color: "lavender",
  },
];

export const places = [
  { name: "Iquitos, Loreto", lon: -73.25, lat: -3.75, text: "Dengue and arbovirus serosurveys in peri-urban and rural communities." },
  { name: "Lima", lon: -77.04, lat: -12.05, text: "Health Innovation Laboratory, UPCH. Urban heat and SALURBAL-Climate Peru." },
  { name: "New Haven", lon: -72.92, lat: 41.31, text: "Yale School of Public Health. PhD and GHES fellowship." },
];

export const talks = [
  { year: 2025, kind: "Panel", title: "Urban environments and urban policy in Latin America (SALURBAL)", venue: "CityMove community of practice, UNALM, Lima" },
  { year: 2025, kind: "Oral", title: "Temporal dynamics of dengue transmission and the indirect impact of a malaria control program in the Peruvian Amazon", venue: "GHES Research-in-Progress meeting, Yale" },
  { year: 2024, kind: "Oral", title: "Rethinking spatial units for malaria prediction: watershed-based boundaries in the Amazon", venue: "ASTMH Annual Meeting, Chicago" },
  { year: 2024, kind: "Poster", title: "Zika and chikungunya force of infection and seroepidemiology in rural villages of the Peruvian Amazon", venue: "ASTMH Annual Meeting, Chicago" },
  { year: 2023, kind: "Oral", title: "Dengue seroepidemiology related to deforestation rates in Peruvian Amazon rural villages", venue: "ASTMH Annual Meeting, Chicago" },
];
