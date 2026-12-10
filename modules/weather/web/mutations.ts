/** What every mutation reply selects. The screen comes whole, as JSON. */
const REPLY = 'screen { schemaVersion screenId rev version hash minRenderer maxAgeSec source params spec } message tone';

/** The GraphQL documents for the mutations the weather screen may call, by name. */
export const mutations: Record<string, string> = {
  changeCity: `mutation ChangeCity($city: String!, $units: TemperatureUnit) { changeCity(city: $city, units: $units) { ${REPLY} } }`,
  changeUnits: `mutation ChangeUnits($city: String!, $units: TemperatureUnit!) { changeUnits(city: $city, units: $units) { ${REPLY} } }`,
  refreshWeather: `mutation RefreshWeather($city: String!, $units: TemperatureUnit) { refreshWeather(city: $city, units: $units) { ${REPLY} } }`,
};
