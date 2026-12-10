import { templateProblems } from '@weather-sdui/screen-registry';
import type { JsonModel } from './gemini.js';
import { applyPatch, PatchError, type PatchOp } from './patch.js';
import { buildPrompt, ModelProposal, proposalSchema } from './prompt.js';

export { createGemini, ModelError, type JsonModel } from './gemini.js';

export interface Proposal {
  /** The layout with the operations applied. Not saved: a person reviews it first. */
  template: unknown;
  operations: PatchOp[];
  summary: string;
  /** Empty when the proposal passes the contract check. */
  problems: string[];
  attempts: number;
  model: string;
}

export interface ProposeInput {
  template: unknown;
  instruction: string;
  statePaths: string[];
}

/** Turns the model's operations into patch operations, reading each value's JSON text. */
function toOps(answer: ModelProposal): PatchOp[] {
  return answer.operations.map((op, at) => {
    const value = () => {
      try {
        return JSON.parse(op.valueJson ?? 'null') as unknown;
      } catch {
        throw new PatchError(`operation ${at + 1}: valueJson is not JSON`);
      }
    };
    switch (op.op) {
      case 'move':
        if (!op.from) throw new PatchError(`operation ${at + 1}: move needs from`);
        return { op: 'move', from: op.from, path: op.path };
      case 'remove':
        return { op: 'remove', path: op.path };
      default:
        return { op: op.op, path: op.path, value: value() };
    }
  });
}

/**
 * Asks the model for a change to a layout in words, applies its patch to a copy, and checks the
 * result against the contract. One more try, with the problems, if the first is refused. Nothing
 * is saved here.
 */
export async function proposeChange(model: JsonModel, { template, instruction, statePaths }: ProposeInput, attempts = 2): Promise<Proposal> {
  let problems: string[] = [];
  let used = '';
  let last: Omit<Proposal, 'attempts' | 'model'> = { template, operations: [], summary: '', problems: [] };
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const { text, model: answeredBy } = await model.generate(buildPrompt({ instruction, layout: template, statePaths, problems }), proposalSchema);
    used = answeredBy;
    let answer: ModelProposal;
    try {
      answer = ModelProposal.parse(JSON.parse(text));
    } catch {
      problems = ['The answer was not JSON in the requested shape.'];
      last = { template, operations: [], summary: '', problems };
      continue;
    }
    try {
      const operations = toOps(answer);
      const changed = applyPatch(template, operations);
      problems = templateProblems(changed);
      last = { template: changed, operations, summary: answer.summary, problems };
    } catch (error) {
      if (!(error instanceof PatchError)) throw error;
      problems = [error.message];
      last = { template, operations: [], summary: answer.summary, problems };
    }
    if (problems.length === 0) return { ...last, attempts: attempt, model: used };
  }
  return { ...last, attempts, model: used };
}

