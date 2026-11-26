import { describe, it, expect } from 'vitest';
import { GeminiEvaluator } from '../src/gemini.js';

describe('GeminiEvaluator', () => {
  it('correctly detects presence of API key', () => {
    const noKeyEvaluator = new GeminiEvaluator({ apiKey: '' });
    expect(noKeyEvaluator.hasApiKey()).toBe(false);

    const dummyEvaluator = new GeminiEvaluator({ apiKey: 'AIzaSyFakeKeyForTesting12345' });
    expect(dummyEvaluator.hasApiKey()).toBe(true);
  });

  it('rejects evaluation when submissions list is empty', async () => {
    const evaluator = new GeminiEvaluator({ apiKey: 'test' });
    await expect(evaluator.evaluateRound('Prompt', 'en', [])).rejects.toThrow(
      'No submissions provided for evaluation'
    );
  });

  it('throws informative error when API key is missing', async () => {
    const evaluator = new GeminiEvaluator({ apiKey: '' });
    await expect(
      evaluator.evaluateRound('Prompt', 'en', [
        { clientToken: 't1', nickname: 'Alice', photoPaths: [] }
      ])
    ).rejects.toThrow('GEMINI_API_KEY is not configured');
  });
});
