import type { FastifyPluginAsync } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import type { RoundStateManager } from '../state.js';
import type { SSEManager } from '../sse.js';
import type { GeminiEvaluator } from '../gemini.js';

interface RoundRoutesOptions {
  stateManager: RoundStateManager;
  sseManager: SSEManager;
  geminiEvaluator: GeminiEvaluator;
  getJoinUrl: () => string;
  getQrDataUrl: () => string;
}

export const roundRoutes: FastifyPluginAsync<RoundRoutesOptions> = async (fastify, options) => {
  const { stateManager, sseManager, geminiEvaluator, getJoinUrl, getQrDataUrl } = options;

  // Read prompts dataset
  const promptsFilePath = path.resolve(process.cwd(), 'src/data/prompts.json');
  let promptsList: string[] = [];
  try {
    if (fs.existsSync(promptsFilePath)) {
      promptsList = JSON.parse(fs.readFileSync(promptsFilePath, 'utf8'));
    }
  } catch {
    promptsList = [
      'A futuristic space exploration rover',
      'An impenetrable medieval castle gatehouse',
      'A whimsical mythical creature that loves sweets',
      'The ultimate multi-level treehouse sanctuary'
    ];
  }

  // GET /api/round - Current status, join URL, QR code, participants
  fastify.get('/api/round', async () => {
    return stateManager.getStatus(getJoinUrl(), getQrDataUrl());
  });

  // GET /api/prompts/random - Random building prompt
  fastify.get('/api/prompts/random', async () => {
    const randomIndex = Math.floor(Math.random() * promptsList.length);
    return { prompt: promptsList[randomIndex] || 'Build something extraordinary!' };
  });

  // POST /api/round/start - Start round
  fastify.post<{ Body: { prompt: string; language?: string } }>('/api/round/start', async (req, reply) => {
    const { prompt, language } = req.body || {};
    if (!prompt || prompt.trim() === '') {
      return reply.code(400).send({ error: 'Challenge prompt is required to start a round' });
    }

    stateManager.startRound(prompt, language || 'en');
    sseManager.broadcast({
      type: 'ROUND_STATE_CHANGED',
      payload: {
        roundId: stateManager.getRoundId(),
        state: stateManager.getState(),
        prompt: stateManager.getPrompt(),
        language: stateManager.getLanguage(),
        participantCount: stateManager.getParticipantCount()
      }
    });

    return stateManager.getStatus(getJoinUrl(), getQrDataUrl());
  });

  // POST /api/round/evaluate - Lock submissions, evaluate builds with Gemini
  fastify.post<{ Body: { language?: string } }>('/api/round/evaluate', async (req, reply) => {
    if (stateManager.getState() !== 'BUILDING') {
      return reply.code(400).send({
        error: `Cannot evaluate round in state: ${stateManager.getState()}`
      });
    }

    const submissions = stateManager.getSubmissionsForEvaluation();
    if (submissions.length === 0) {
      return reply.code(400).send({
        error: 'Cannot evaluate: no builds have been submitted yet!'
      });
    }

    const language = (req.body?.language || stateManager.getLanguage() || 'en').trim();
    stateManager.setLanguage(language);
    stateManager.setEvaluating();

    sseManager.broadcast({
      type: 'ROUND_STATE_CHANGED',
      payload: {
        roundId: stateManager.getRoundId(),
        state: stateManager.getState(),
        prompt: stateManager.getPrompt(),
        language: stateManager.getLanguage(),
        participantCount: stateManager.getParticipantCount()
      }
    });

    // Run Gemini evaluation asynchronously and push via SSE
    (async () => {
      try {
        const result = await geminiEvaluator.evaluateRound(
          stateManager.getPrompt(),
          language,
          submissions
        );

        stateManager.setEvaluationResult(result);
        sseManager.broadcast({
          type: 'EVALUATION_COMPLETED',
          payload: result
        });
      } catch (err: any) {
        stateManager.setEvaluationFailed();
        sseManager.broadcast({
          type: 'EVALUATION_FAILED',
          payload: {
            error: err.message || 'Gemini evaluation encountered an unexpected error.',
            retryable: true
          }
        });
      }
    })();

    return {
      message: 'Evaluation initiated',
      status: stateManager.getStatus(getJoinUrl(), getQrDataUrl())
    };
  });

  // POST /api/round/reset - Reset session
  fastify.post('/api/round/reset', async () => {
    stateManager.resetRound();
    sseManager.broadcast({
      type: 'ROUND_STATE_CHANGED',
      payload: {
        roundId: stateManager.getRoundId(),
        state: stateManager.getState(),
        prompt: stateManager.getPrompt(),
        language: stateManager.getLanguage(),
        participantCount: stateManager.getParticipantCount()
      }
    });

    return stateManager.getStatus(getJoinUrl(), getQrDataUrl());
  });
};
