import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import type { GeminiEvaluationResponse, ParticipantSubmission } from './types.js';

export interface GeminiEvaluatorOptions {
  apiKey?: string;
  modelName?: string;
  timeoutMs?: number;
}

export class GeminiEvaluator {
  private client: GoogleGenAI | null = null;
  private modelName: string;
  private timeoutMs: number;

  constructor(options: GeminiEvaluatorOptions = {}) {
    const key = options.apiKey || process.env.GEMINI_API_KEY;
    if (key && key.trim() !== '' && key !== 'your_gemini_api_key_here') {
      this.client = new GoogleGenAI({ apiKey: key });
    }
    this.modelName = options.modelName || process.env.GEMINI_MODEL || 'gemini-3.8-flash';
    this.timeoutMs = options.timeoutMs || 25000;
  }

  public hasApiKey(): boolean {
    return this.client !== null;
  }

  public async evaluateRound(
    challengePrompt: string,
    language: string,
    submissions: ParticipantSubmission[]
  ): Promise<GeminiEvaluationResponse> {
    if (submissions.length === 0) {
      throw new Error('No submissions provided for evaluation');
    }

    if (!this.client) {
      throw new Error(
        'GEMINI_API_KEY is not configured. Please set the GEMINI_API_KEY environment variable.'
      );
    }

    const systemInstruction = `You are the charismatic, encouraging, and witty head judge of a casual, high-energy LEGO building competition.
The current build challenge prompt is: "${challengePrompt}".
Target language for evaluation: "${language || 'en'}".

CRITICAL INSTRUCTIONS:
1. Write all builder critiques, positive highlights, creative superlatives, and the winner announcement entirely in the language corresponding to language code "${language || 'en'}".
2. Each builder's photos in the request are explicitly prefaced with a marker formatted as "=== Builder: <nickname> (Photo X of Y) ===". You MUST attribute builds and photos strictly based on these builder identifier tags.
3. For every single participant:
   - Provide enthusiastic praise highlighting what is specifically commendable, creative, or clever in their build.
   - Mention constructive techniques (color choices, structural stability, unexpected parts usage).
   - Award a unique, humorous, and memorable superlative title (e.g. "The Gravity Defier", "Master of Monochromatic Chaos", "Mistrz Konstrukcyjnej Brawury").
4. If a participant submitted a non-LEGO object or playful entry, critique it humorously within the LEGO lore and spirit of fair play without rejecting it.
5. Select exactly ONE overall winner and clearly justify why their creation best embodied the challenge prompt, storytelling, and brick ingenuity.`;

    const contents: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
      {
        text: `Build Challenge Prompt: "${challengePrompt}"\nTarget Language: "${language || 'en'}"\n\nHere are the competitor submissions:`
      }
    ];

    for (const sub of submissions) {
      const totalPhotos = sub.photoPaths.length;
      for (let i = 0; i < totalPhotos; i++) {
        const photoPath = sub.photoPaths[i];
        if (fs.existsSync(photoPath)) {
          const imageBuffer = fs.readFileSync(photoPath);
          const base64Data = imageBuffer.toString('base64');
          contents.push({
            text: `=== Builder: ${sub.nickname} (Photo ${i + 1} of ${totalPhotos}) ===`
          });
          contents.push({
            inlineData: {
              mimeType: 'image/jpeg',
              data: base64Data
            }
          });
        }
      }
    }

    const responseSchema = {
      type: 'OBJECT',
      properties: {
        roundSummary: {
          type: 'STRING',
          description: 'A brief, energetic 1-2 sentence atmospheric summary of the competition round.'
        },
        critiques: {
          type: 'ARRAY',
          description: 'Critique and accolades for each builder.',
          items: {
            type: 'OBJECT',
            properties: {
              nickname: {
                type: 'STRING',
                description: 'The exact nickname of the builder.'
              },
              creativeHighlights: {
                type: 'STRING',
                description: 'A 2-3 sentence charismatic review highlighting the best parts of the build.'
              },
              strengths: {
                type: 'ARRAY',
                items: { type: 'STRING' },
                description: '2-3 specific bullet points of what worked well.'
              },
              humorousSuperlative: {
                type: 'STRING',
                description: 'A playful, honorable superlative award title given to this builder.'
              }
            },
            required: ['nickname', 'creativeHighlights', 'strengths', 'humorousSuperlative']
          }
        },
        winner: {
          type: 'OBJECT',
          properties: {
            nickname: {
              type: 'STRING',
              description: 'The winning builder nickname.'
            },
            winningReason: {
              type: 'STRING',
              description: '2-3 sentence celebratory justification of why this creation won.'
            },
            awardTitle: {
              type: 'STRING',
              description: 'The grand champion award title.'
            }
          },
          required: ['nickname', 'winningReason', 'awardTitle']
        }
      },
      required: ['roundSummary', 'critiques', 'winner']
    };

    let attempt = 0;
    const maxAttempts = 2;
    let lastError: Error | null = null;

    while (attempt < maxAttempts) {
      attempt++;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

        const response = await this.client.models.generateContent({
          model: this.modelName,
          contents,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: responseSchema as any
          }
        });

        clearTimeout(timeout);

        const rawText = response.text || '';
        if (!rawText.trim()) {
          throw new Error('Gemini returned an empty response');
        }

        const parsed = JSON.parse(rawText) as GeminiEvaluationResponse;
        this.validateParsedEvaluation(parsed, submissions);
        return parsed;
      } catch (err: any) {
        lastError = err;
        if (attempt >= maxAttempts) {
          break;
        }
        // Short delay before retry
        await new Promise(res => setTimeout(res, 1000));
      }
    }

    throw new Error(
      `Gemini evaluation failed after ${maxAttempts} attempts: ${lastError?.message || 'Unknown error'}`
    );
  }

  private validateParsedEvaluation(
    result: GeminiEvaluationResponse,
    submissions: ParticipantSubmission[]
  ): void {
    if (!result.roundSummary || !Array.isArray(result.critiques) || !result.winner) {
      throw new Error('Malformed evaluation response: missing required top-level keys');
    }

    if (!result.winner.nickname || !result.winner.winningReason) {
      throw new Error('Malformed evaluation response: winner details missing');
    }

    // Ensure all builders have at least an entry, or fill if missing
    const evaluatedNicknames = new Set(result.critiques.map(c => c.nickname.toLowerCase()));
    for (const sub of submissions) {
      if (!evaluatedNicknames.has(sub.nickname.toLowerCase())) {
        result.critiques.push({
          nickname: sub.nickname,
          creativeHighlights: 'A wonderfully imaginative creation with bold brick placements!',
          strengths: ['Great enthusiasm', 'Clever color combinations'],
          humorousSuperlative: 'The Master of Spontaneous Engineering'
        });
      }
    }
  }
}
