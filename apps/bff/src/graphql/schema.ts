import { buildSubgraphSchema } from '@apollo/subgraph';
import type { BffModule } from '@weather-sdui/sdui-contract';
import { GraphQLError, GraphQLScalarType, Kind, parse, type ValueNode } from 'graphql';
import { ScreenParams } from '../screens/builder.js';

/**
 * The host's own part of the subgraph: screens and mutation replies, shared by every module.
 * Federation 2 from the start, so the schema can join a supergraph behind Apollo Router later.
 */
const typeDefs = parse(/* GraphQL */ `
  extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", import: ["@key"])

  "Any JSON value. Used for a screen's json-render spec, which Zod checks instead."
  scalar JSON

  "A server-driven screen: metadata around a json-render spec (root, elements, state)."
  type Screen {
    schemaVersion: Int!
    screenId: ID!
    rev: String!
    maxAgeSec: Int!
    source: String!
    params: JSON!
    spec: JSON!
  }

  "What every mutation answers: a new screen, a message, or both."
  type ActionReply {
    screen: Screen
    message: String
    tone: String
  }

  type Query {
    "Builds a screen for the person asking: its stored layout with the data merged in."
    screen(id: ID!, params: JSON): Screen!
  }

  type Mutation {
    "Always true. Modules add the real mutations."
    ping: Boolean!
  }
`);

const literal = (node: ValueNode): unknown => {
  switch (node.kind) {
    case Kind.OBJECT:
      return Object.fromEntries(node.fields.map((field) => [field.name.value, literal(field.value)]));
    case Kind.LIST:
      return node.values.map(literal);
    case Kind.INT:
    case Kind.FLOAT:
      return Number(node.value);
    case Kind.STRING:
    case Kind.BOOLEAN:
    case Kind.ENUM:
      return node.value;
    default:
      return null;
  }
};

export const JSONScalar = new GraphQLScalarType({
  name: 'JSON',
  serialize: (value) => value,
  parseValue: (value) => value,
  parseLiteral: literal,
});

interface HostContext {
  screen(id: string, params: Record<string, string>): Promise<unknown>;
}

const resolvers = {
  JSON: JSONScalar,
  Query: {
    screen(_: unknown, args: { id: string; params?: unknown }, ctx: HostContext) {
      const params = ScreenParams.safeParse(args.params ?? {});
      if (!params.success) throw new GraphQLError('params must be an object of short strings.', { extensions: { code: 'BAD_USER_INPUT' } });
      return ctx.screen(args.id, params.data);
    },
  },
  Mutation: { ping: () => true },
};

/** The whole subgraph: the host's part, then each module's types and resolvers. */
export const buildSchema = (modules: readonly BffModule[]) =>
  buildSubgraphSchema([
    { typeDefs, resolvers },
    ...modules.map((module) => ({ typeDefs: module.typeDefs, resolvers: module.resolvers as never })),
  ]);
