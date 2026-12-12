// 1. Select HTML elements
const searchForm = document.getElementById("search-form");
const countryInput = document.getElementById("country-input");
const statusMessage = document.getElementById("status-message");
const resultCard = document.getElementById("result-card");
const quickChips = document.querySelectorAll(".chip");

const flagImg = document.getElementById("country-flag");
const nameEl = document.getElementById("country-name");
const capitalEl = document.getElementById("country-capital");
const regionEl = document.getElementById("country-region");
const populationEl = document.getElementById("country-population");
const currencyEl = document.getElementById("country-currency");
const languagesEl = document.getElementById("country-languages");

// Helper: Title-case user input (e.g., "south africa" -> "South Africa")
function formatCountryName(name) {
  const minorWords = ["and", "of", "the"];
  return name
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word, index) => {
      if (index > 0 && minorWords.includes(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

// 2. Fetch Region & Official Languages dynamically from Wikidata's public API
async function fetchWikidataDetails(countryName) {
  try {
    // Step A: Search Wikidata for the country's entity ID (e.g., Kenya -> Q114)
    const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
      countryName
    )}&language=en&format=json&origin=*`;
    const searchRes = await fetch(searchUrl);
    const searchData = await searchRes.json();

    if (!searchData.search || searchData.search.length === 0) {
      return { region: "N/A", languages: "N/A" };
    }

    const entityId = searchData.search[0].id;

    // Step B: Get claims for Continent (P30) and Official Language (P37)
    const entityUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${entityId}&props=claims&format=json&origin=*`;
    const entityRes = await fetch(entityUrl);
    const entityData = await entityRes.json();
    const claims = entityData.entities[entityId]?.claims || {};

    // Extract entity IDs for continent (P30) and languages (P37)
    const continentIds = (claims.P30 || [])
      .map((c) => c.mainsnak?.datavalue?.value?.id)
      .filter(Boolean);
    const languageIds = (claims.P37 || [])
      .map((c) => c.mainsnak?.datavalue?.value?.id)
      .filter(Boolean);

    const allIdsToResolve = [...new Set([...continentIds, ...languageIds])];
    if (allIdsToResolve.length === 0) {
      return { region: "N/A", languages: "N/A" };
    }

    // Step C: Resolve those IDs into human-readable English names
    const labelsUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${allIdsToResolve.join(
      "|"
    )}&props=labels&languages=en&format=json&origin=*`;
    const labelsRes = await fetch(labelsUrl);
    const labelsData = await labelsRes.json();
    const entities = labelsData.entities || {};

    const region =
      continentIds
        .map((id) => entities[id]?.labels?.en?.value)
        .filter(Boolean)
        .join(", ") || "N/A";

    const languages =
      languageIds
        .map((id) => entities[id]?.labels?.en?.value)
        .filter(Boolean)
        .join(", ") || "N/A";

    return { region, languages };
  } catch (err) {
    console.warn("Wikidata lookup warning:", err);
    return { region: "N/A", languages: "N/A" };
  }
}

// 3. Main function: Fetch all country details dynamically
async function fetchCountryData(rawQuery) {
  const countryName = formatCountryName(rawQuery);
  showStatus(`Searching for ${countryName}...`, "loading");
  resultCard.classList.add("hidden");

  try {
    // Fetch Capital/ISO, Currency, Population, and Wikidata Region/Languages in parallel
    const [capitalRes, currencyRes, popRes, wikiDetails] = await Promise.all([
      fetch("https://countriesnow.space/api/v0.1/countries/capital", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country: countryName }),
      }),
      fetch("https://countriesnow.space/api/v0.1/countries/currency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country: countryName }),
      }),
      fetch("https://countriesnow.space/api/v0.1/countries/population", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country: countryName }),
      }),
      fetchWikidataDetails(countryName),
    ]);

    const capitalData = await capitalRes.json();
    const currencyData = await currencyRes.json();
    const popData = await popRes.json();

    // Validate if the country exists
    if (capitalData.error || !capitalData.data) {
      throw new Error(`Country "${countryName}" not found. Check spelling and try again.`);
    }

    // Extract dynamic API values
    const officialName = capitalData.data.name || countryName;
    const iso2 = (capitalData.data.iso2 || "").toLowerCase();
    const capital = capitalData.data.capital || "N/A";
    const currency = currencyData.data?.currency || "N/A";

    let population = "N/A";
    if (popData.data?.populationCounts?.length > 0) {
      const latest = popData.data.populationCounts[popData.data.populationCounts.length - 1];
      population = Number(latest.value).toLocaleString();
    }

    // 4. Update the DOM with live fetched results
    flagImg.src = iso2 ? `https://flagcdn.com/w320/${iso2}.png` : "";
    flagImg.alt = `Flag of ${officialName}`;
    nameEl.textContent = officialName;
    capitalEl.textContent = capital;
    regionEl.textContent = wikiDetails.region;
    populationEl.textContent = population;
    currencyEl.textContent = currency;
    languagesEl.textContent = wikiDetails.languages;

    statusMessage.classList.add("hidden");
    resultCard.classList.remove("hidden");
  } catch (error) {
    console.error("Fetch Error:", error);
    showStatus(error.message || "Unable to load country data.", "error");
  }
}

function showStatus(message, type) {
  statusMessage.textContent = message;
  statusMessage.className = `status ${type}`;
}

// 5. Event Listeners
searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const query = countryInput.value.trim();
  if (query) {
    fetchCountryData(query);
  }
});

quickChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const selectedCountry = chip.getAttribute("data-country");
    countryInput.value = selectedCountry;
    fetchCountryData(selectedCountry);
  });
});

// Load initial country on startup
fetchCountryData("Kenya");