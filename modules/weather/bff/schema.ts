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
    UNAVAILABLE
  }

  "An expected failure, in the reply instead of GraphQL errors."
  type WeatherUnavailable {
    problem: WeatherProblem!
    message: String!
  }

  union WeatherResult = WeatherReport | WeatherUnavailable

  extend type Query {
    weather(city: String!, units: TemperatureUnit = F): WeatherResult!
  }

  extend type Mutation {
    "Shows another city. Replies with the new screen."
    changeCity(city: String!, units: TemperatureUnit = F): ActionReply!
    "Shows the same city in other units."
    changeUnits(city: String!, units: TemperatureUnit!): ActionReply!
    "Gets fresh weather, skipping the cache."
    refreshWeather(city: String!, units: TemperatureUnit = F): ActionReply!
  }
`);
