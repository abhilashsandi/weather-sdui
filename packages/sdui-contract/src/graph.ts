export interface GraphIssue {
  path: (string | number)[];
  message: string;
}

/**
 * The elements must form a tree from the root: every child exists, and no element is a child
 * twice, so a renderer can never loop. Iterative, so a deep screen cannot overflow the stack.
 */
export function graphIssues(root: string, elements: Record<string, { children?: string[] | undefined }>): GraphIssue[] {
  const issues: GraphIssue[] = [];
  const has = (name: string) => Object.hasOwn(elements, name);
  if (!has(root)) issues.push({ path: ['root'], message: `root "${root}" is not in elements` });
  const seen = new Set([root]);
  for (const [key, element] of Object.entries(elements)) {
    element.children?.forEach((child, index) => {
      const path = ['elements', key, 'children', index];
      if (!has(child)) issues.push({ path, message: `unknown child "${child}"` });
      else if (seen.has(child)) issues.push({ path, message: `"${child}" is used more than once` });
      seen.add(child);
    });
  }
  return issues;
}
