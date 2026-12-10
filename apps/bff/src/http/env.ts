import type { BffContext } from '@weather-sdui/sdui-contract';

/** What Hono's middleware puts on each request, for the handlers after it. */
export type Env = { Variables: { requestId: string; session: BffContext['session'] } };
