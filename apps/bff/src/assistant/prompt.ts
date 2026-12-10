import { ACTION_PARAMS, components, CONTAINERS } from '@weather-sdui/sdui-contract';
import { z } from 'zod';

/** What the model must answer: a summary and JSON Patch operations, values as JSON text. */
export const ModelProposal = z.object({
  summary: z.string().max(400).describe('One or two plain sentences: what you changed, or why nothing could be changed.'),
  operations: z
    .array(
      z.object({
        op: z.enum(['add', 'remove', 'replace', 'move']),
        path: z.string().describe('JSON Pointer under /spec, such as /spec/elements/page/children.'),
        from: z.string().optional().describe('For move only: where the value comes from.'),
        valueJson: z.string().optional().describe('For add and replace: the new value, written as JSON text.'),
      }),
    )
    .max(40),
});
export type ModelProposal = z.infer<typeof ModelProposal>;

/** The JSON Schema Gemini constrains its answer to. */
export const proposalSchema = z.toJSONSchema(ModelProposal, { target: 'draft-2020-12' });

/** The catalog, as the model needs it: each component's props as JSON Schema, and the actions. */
function catalogText(): string {
  const list = Object.entries(components).map(([name, definition]) => ({
    component: name,
    description: definition.description,
    holdsChildren: CONTAINERS.includes(name as never),
    props: z.toJSONSchema(definition.props, { unrepresentable: 'any' }),
  }));
  const actions = Object.entries(ACTION_PARAMS).map(([name, params]) => ({ action: name, params: z.toJSONSchema(params, { unrepresentable: 'any' }) }));
  return JSON.stringify({ components: list, actions });
}

export interface PromptInput {
  instruction: string;
  layout: unknown;
  /** The state paths the screen's data provides, such as /weather/temperature. */
  statePaths: string[];
  /** Problems with the previous attempt, to fix this time. */
  problems?: string[];
}

/**
 * The instructions for one proposal. The model sees the layout and the names of the data paths,
 * never the data itself, and must answer with patch operations the BFF checks before anyone sees
 * them.
 */
export function buildPrompt({ instruction, layout, statePaths, problems }: PromptInput): string {
  return [
    'You edit the layout of one screen in a server-driven UI. The layout is a json-render spec: `spec.root` names the top element, `spec.elements` maps ids to elements, and `spec.state` holds starting values. The server puts live data into state before the screen is drawn.',
    '',
    'Answer with JSON Patch (RFC 6902) operations on the layout below, and a short summary.',
    'Rules:',
    '- Paths must start with /spec. Never change screenId, rev or maxAgeSec.',
    '- For add and replace, write the new value as JSON text in valueJson. For move, give from and path.',
    '- An element is an object { "type", "props", "children"?, "on"?, "visible"? }. Only components that hold children may have children.',
    '- An element shows only if its id is listed in a parent\'s children. Every id in children must exist in spec.elements, and each element has one parent.',
    '- To move an element, replace its parent\'s children list with the new order.',
    '- New ids: lowercase letters, digits and hyphens, not used yet.',
    '- Use only the components, props and actions in the catalog. Props not listed there are refused.',
    '- Text that depends on data is { "$state": "<path>" }. Use only these data paths: ' + statePaths.join(', '),
    '- visible is true, false, { "$state": path }, { "$state": path, "not": true }, { "$state": path, "eq": value } or { "$state": path, "neq": value }.',
    '- Do not change spec.state unless asked. Keep the change as small as the request needs.',
    '- If the request cannot be done with these components, return no operations and say why in the summary.',
    '',
    `Catalog: ${catalogText()}`,
    '',
    `Layout: ${JSON.stringify(layout)}`,
    '',
    `Request: ${instruction}`,
    ...(problems?.length
      ? ['', 'Your previous answer was refused for these reasons. Answer again, fixing them, starting from the same layout:', ...problems.map((p) => `- ${p}`)]
      : []),
  ].join('\n');
}
