/**
 * Calls Gemini's generateContent over REST, asking for JSON that matches a schema. The key is
 * sent only in the `x-goog-api-key` header and never logged or returned.
 */
export interface GeminiOptions {
  apiKey: string;
  /** Models to try in order, such as ['gemini-3.8-flash', 'gemini-3.5-flash-lite']. A busy one passes to the next. */
  models: string[];
  /** For tests: a stand-in for https://generativelanguage.googleapis.com. */
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** How long to wait before asking a busy model once more. */
  retryDelayMs?: number;
}

export interface JsonModel {
  /** The model's reply text, which should be JSON matching `schema`, and which model answered. */
  generate(prompt: string, schema: object): Promise<{ text: string; model: string }>;
}

export class ModelError extends Error {}
/** Gemini answered 429 or 503: busy for now, worth another try or another model. */
class BusyError extends ModelError {}
/** No answer in time, or no connection: the next model is asked straight away. */
class SilentError extends ModelError {}

const MODEL_NAME = /^[a-z0-9.-]+$/;

export function createGemini({ apiKey, models, baseUrl = 'https://generativelanguage.googleapis.com', fetch: send = fetch, timeoutMs = 20_000, retryDelayMs = 3000 }: GeminiOptions): JsonModel {
  if (models.length === 0 || models.some((model) => !MODEL_NAME.test(model))) throw new Error(`GEMINI_MODEL "${models.join(',')}" is not a list of model names.`);

  async function once(model: string, prompt: string, schema: object): Promise<string> {
    let response: Response;
    try {
      response = await send(`${baseUrl}/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0.2 },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') throw new SilentError(`${model} did not answer in time.`);
      // Say why, such as ENOTFOUND (no DNS), ECONNREFUSED or ETIMEDOUT (blocked or a proxy is
      // needed), or a certificate error (a company proxy that inspects TLS).
      const cause = (error as { cause?: { code?: string; message?: string } }).cause;
      throw new SilentError(`${model} could not be reached (${cause?.code ?? cause?.message ?? (error instanceof Error ? error.message : 'no detail')}).`);
    }
    const body = (await response.json().catch(() => undefined)) as
      | { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; error?: { status?: string; message?: string } }
      | undefined;
    if (!response.ok) {
      // Gemini's own message, which never contains the key; cut short for the studio.
      const message = `${model} answered ${response.status}${body?.error?.status ? ` ${body.error.status}` : ''}: ${(body?.error?.message ?? '').slice(0, 200)}`;
      throw new (response.status === 429 || response.status === 503 ? BusyError : ModelError)(message);
    }
    const text = body?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
    if (!text) throw new ModelError(`${model} gave no answer (${body?.candidates?.[0]?.finishReason ?? 'no reason given'}).`);
    return text;
  }

  return {
    async generate(prompt, schema) {
      let last: ModelError | undefined;
      for (const model of models) {
        // A busy model gets one more try after a pause; a silent one none. Then the next model.
        for (let attempt = 1; attempt <= 2; attempt += 1) {
          try {
            return { text: await once(model, prompt, schema), model };
          } catch (error) {
            if (!(error instanceof BusyError || error instanceof SilentError)) throw error;
            last = error;
            if (error instanceof SilentError) break;
            if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
          }
        }
      }
      throw new ModelError(`Gemini is busy or not answering: ${last?.message ?? ''}`);
    },
  };
}
