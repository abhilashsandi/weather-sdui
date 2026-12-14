import { buildSubgraphSchema } from '@apollo/subgraph';
import type { BffModule } from '@weather-sdui/sdui-contract';
import { GraphQLError, GraphQLScalarType, Kind, parse, type ValueNode } from 'graphql';
import { z } from 'zod';
import { GUEST, personaById } from '../auth/personas.js';
import { whoIs } from '../http/session.js';
import { ScreenParams } from '../screens/builder.js';
import { shownPages, type PageDirectory } from '../screens/pages.js';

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
    "The registry version this screen was built from."
    version: Int
    "SHA-256 of that version's layout: the same hash means the same layout."
    hash: String
    "The oldest renderer version that can draw it."
    minRenderer: String
    "The layout variant served, such as expert. Null for the default layout."
    variant: String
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

  "What the app says about itself. The tenant comes from the session or token, never from here."
  input ClientContext {
    platform: String
    appVersion: String
    "Semver of the app's SDUI renderer; decides which screen version it gets."
    rendererVersion: String
    locale: String
  }

  "A persona the demo sign-in offers."
  type PersonaOption {
    id: ID!
    label: String!
    description: String!
  }

  "Who is asking: from the signed-in token, or a guest."
  type Me {
    persona: ID!
    label: String!
    "Permissions, such as weather.station: pages and elements that need one are only sent to people who have it."
    entitlements: [String!]!
    "Every persona the demo sign-in offers."
    personas: [PersonaOption!]!
  }

  "A page the apps show: from a module's module.json, or made and published in the studio."
  type Page {
    "Where it lives, such as /weather/today."
    path: String!
    "The menu entry and the page title."
    title: String!
    "The screen it shows: ask for it with the screen query."
    screenId: ID!
    "The module whose mutations the page's actions call."
    module: ID!
    "Only people with this permission may open it. Menus hide it from everyone else."
    requires: String
    "module or studio"
    source: String!
    "Left out of menus: the page's address still works, such as for a link from another page."
    hidden: Boolean!
  }

  type Query {
    "Who is asking. Apps use it for menus; the BFF checks permissions again for every screen."
    me: Me!
    "Every page, in menu order: the modules' pages, then the pages published in the studio. A page whose feature flag is off is left out. Apps leave out of their menus the hidden ones and the ones the person may not open."
    pages: [Page!]!
    "Builds a screen for the person asking: the layout picked for their renderer, with the data merged in. params are the screen's own inputs, such as { city }."
    screen(id: ID!, ctx: ClientContext!, params: JSON): Screen!
  }

  type Mutation {
    "Always true. Modules add the real mutations."
    ping: Boolean!
  }
`);

/** A JSON value written in the query; a $variable inside it takes the variable's value. */
const literal = (node: ValueNode, variables?: Record<string, unknown> | null): unknown => {
  switch (node.kind) {
    case Kind.OBJECT:
      return Object.fromEntries(node.fields.map((field) => [field.name.value, literal(field.value, variables)]));
    case Kind.LIST:
      return node.values.map((value) => literal(value, variables));
    case Kind.VARIABLE:
      return variables?.[node.name.value] ?? null;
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
  session: { persona: string };
  flag?(key: string, fallback: boolean): Promise<boolean>;
  screen(id: string, params: Record<string, string>, client?: Record<string, string>): Promise<unknown>;
}

const ClientInput = z.strictObject({
  platform: z.string().max(40).optional(),
  appVersion: z.string().max(40).optional(),
  rendererVersion: z.string().max(40).optional(),
  locale: z.string().max(35).optional(),
});

const resolversFor = (pages?: PageDirectory) => ({
  JSON: JSONScalar,
  Query: {
    // A page whose flag is off is left out: its menus never show it.
    pages: async (_: unknown, __: unknown, ctx: HostContext) => (pages ? shownPages(await pages.all(), ctx.flag?.bind(ctx)) : []),
    me: (_: unknown, __: unknown, ctx: HostContext) => whoIs(personaById(ctx.session.persona) ?? GUEST),
    screen(_: unknown, args: { id: string; ctx?: unknown; params?: unknown }, ctx: HostContext) {
      const params = ScreenParams.safeParse(args.params ?? {});
      if (!params.success) throw new GraphQLError('params must be an object of short strings.', { extensions: { code: 'BAD_USER_INPUT' } });
      const client = ClientInput.safeParse(Object.fromEntries(Object.entries(args.ctx ?? {}).filter(([, value]) => value != null)));
      if (!client.success) throw new GraphQLError('ctx fields must be short strings.', { extensions: { code: 'BAD_USER_INPUT' } });
      // What the query says wins over the request headers.
      return ctx.screen(args.id, params.data, client.data);
    },
  },
  Mutation: { ping: () => true },
});

/** The whole subgraph: the host's part, then each module's types and resolvers. `pages` can be left out to print the schema. */
export const buildSchema = (modules: readonly BffModule[], pages?: PageDirectory) =>
  buildSubgraphSchema([
    { typeDefs, resolvers: resolversFor(pages) },
    ...modules.map((module) => ({ typeDefs: module.typeDefs, resolvers: module.resolvers as never })),
  ]);
