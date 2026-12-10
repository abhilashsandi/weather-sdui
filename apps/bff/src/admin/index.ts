import { ApolloServer } from '@apollo/server';
import { depthLimit } from '../graphql/limits.js';
import { adminResolvers, type AdminContext, type Deps } from './resolvers.js';
import { typeDefs } from './schema.js';

export type { AdminContext } from './resolvers.js';

/** The admin API for the studio, at /admin/graphql: its own Apollo Server, behind the admin token. */
export async function createAdminApollo({ production, ...deps }: Deps) {
  const apollo = new ApolloServer<AdminContext>({
    typeDefs,
    resolvers: adminResolvers(deps),
    introspection: !production,
    validationRules: [depthLimit(6)],
    includeStacktraceInErrorResponses: !production,
  });
  await apollo.start();
  return apollo;
}
