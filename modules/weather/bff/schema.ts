import { parse } from 'graphql';

/**
 * The weather part of the subgraph. `City` is a federation entity, so another subgraph can
 * refer to a city by id. Query and Mutation are extended here; the BFF host defines them.
 */
export const typeDefs = parse(/* GraphQL */ `
  enum TemperatureUnit {
    F
    C
  }

  type City @key(fields: "id") {
    "The city as asked for, in lower case with hyphens, such as new-york."
    id: ID!
    name: String
    region: String
    country: String
  }

  type CurrentConditions {
    temperature: Float!
    feelsLike: Float!
    description: String!
    humidity: Int!
    "km/h for C, mph for F."
    windSpeed: Float!
    windDirection: String!
    uvIndex: Int!
  }

  type ForecastDay {
    date: String!
    high: Float!
    low: Float!
    description: String!
    rainChance: Int!
    sunrise: String!
    sunset: String!
  }

  type HourlyForecast {
    "Local time, such as 15:00."
    time: String!
    temperature: Float!
    rainChance: Int!
    description: String!
  }

  type WeatherReport {
    city: City!
    "UTC, as the weather service gives it."
    observedAt: String!
    units: TemperatureUnit!
    current: CurrentConditions!
    days: [ForecastDay!]!
    hours: [HourlyForecast!]!
  }

  enum WeatherProblem {
    INVALID_CITY
    CITY_NOT_FOUND
    INVALID_ZIP
    ZIP_NOT_FOUND
    UNAVAILABLE
  }

  "An expected failure, in the reply instead of GraphQL errors."
  type WeatherUnavailable {
    problem: WeatherProblem!
    message: String!
  }

  union WeatherResult = WeatherReport | WeatherUnavailable

  extend type Query {
    "The weather for a city or a US zip code. Give one of the two."
    weather(city: String, zip: String, units: TemperatureUnit = F): WeatherResult!
  }

  # The screen's actions. Each feature's input has an argument, named by its feature.json
  # (input.param); "by" is the feature's choice value. Older layouts send only city.
  extend type Mutation {
    "Shows the weather a feature looks up: by is the feature's choice, such as zip. Replies with the new screen."
    findWeather(by: String!, city: String, zip: String, airport: String, coords: String, units: TemperatureUnit = F): ActionReply!
    "Shows another city. Kept for layouts made before findWeather."
    changeCity(city: String!, units: TemperatureUnit = F): ActionReply!
    "Shows the same place in other units."
    changeUnits(by: String, city: String, zip: String, airport: String, coords: String, units: TemperatureUnit!): ActionReply!
    "Gets fresh weather, skipping the cache."
    refreshWeather(by: String, city: String, zip: String, airport: String, coords: String, units: TemperatureUnit = F): ActionReply!
  }
`);
