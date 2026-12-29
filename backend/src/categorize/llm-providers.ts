import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { PROMPT_VERSION } from './llm-prompt';

export function makeResultSchema(categoryNames: string[]) {
  return z.object({
    results: z.array(
      z.object({
        key: z.string(),
        category: z.enum(categoryNames as [string, ...string[]]),
        confidence: z.number(),
        reason: z.string(),
      })
    ),
  });
}

export interface LlmProvider {
  modelVersion: string;
  // Returns null when the model gives no answer that fits the schema.
  ask<T>(systemPrompt: string, userPrompt: string, schema: z.ZodType<T>): Promise<T | null>;
}

export function getProvider(): LlmProvider {
  if (process.env.LLM_PROVIDER === 'claude') {
    return claudeProvider();
  }
  return ollamaProvider();
}

function ollamaProvider(): LlmProvider {
  const model = process.env.OLLAMA_MODEL ?? 'qwen3.5:9b';
  const baseUrl = process.env.OLLAMA_URL ?? 'http://localhost:11434';

  return {
    modelVersion: `ollama:${model}@${PROMPT_VERSION}`,
    async ask(systemPrompt, userPrompt, schema) {
      let response: Response;
      try {
        response = await fetch(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
            format: z.toJSONSchema(schema),
            stream: false,
            think: false,
            options: { temperature: 0 },
          }),
        });
      } catch {
        throw new Error(`Can't reach Ollama at ${baseUrl}. Is the Ollama app running?`);
      }

      if (!response.ok) {
        const body = await response.text();
        throw new Error(`Ollama error ${response.status}: ${body}. Did you run "ollama pull ${model}"?`);
      }

      const data = await response.json();
      try {
        return schema.parse(JSON.parse(data.message.content));
      } catch {
        return null;
      }
    },
  };
}

function claudeProvider(): LlmProvider {
  const model = 'claude-opus-5-5';

  return {
    modelVersion: `${model}@${PROMPT_VERSION}`,
    async ask(systemPrompt, userPrompt, schema) {
      const client = new Anthropic();
      const response = await client.beta.messages.parse({
        model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: betaZodOutputFormat(schema) },
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      });
      if (response.stop_reason === 'refusal') {
        return null;
      }
      return response.parsed_output;
    },
  };
}
