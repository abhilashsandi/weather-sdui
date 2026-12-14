/** What every mutation reply selects. The screen comes whole, as JSON. */
const REPLY = 'screen { schemaVersion screenId rev version hash minRenderer variant maxAgeSec source params spec } message tone';

/**
 * The GraphQL documents for the mutations the weather screen may call, by name. Each feature's
 * input is an argument, named by its feature.json; `by` is the feature's choice. changeCity, and
 * a changeUnits or refreshWeather with only a city, serve layouts made before features.
 */
const PLACE = '$by: String, $city: String, $zip: String, $airport: String, $coords: String';
const PLACE_ARGS = 'by: $by, city: $city, zip: $zip, airport: $airport, coords: $coords';

export const mutations: Record<string, string> = {
  findWeather: `mutation FindWeather($by: String!, $city: String, $zip: String, $airport: String, $coords: String, $units: TemperatureUnit) { findWeather(${PLACE_ARGS}, units: $units) { ${REPLY} } }`,
  changeCity: `mutation ChangeCity($city: String!, $units: TemperatureUnit) { changeCity(city: $city, units: $units) { ${REPLY} } }`,
  changeUnits: `mutation ChangeUnits(${PLACE}, $units: TemperatureUnit!) { changeUnits(${PLACE_ARGS}, units: $units) { ${REPLY} } }`,
  refreshWeather: `mutation RefreshWeather(${PLACE}, $units: TemperatureUnit) { refreshWeather(${PLACE_ARGS}, units: $units) { ${REPLY} } }`,
};
