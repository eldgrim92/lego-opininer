import type { FastifyPluginAsync } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { RoundStateManager } from '../state.js';
import type { SSEManager } from '../sse.js';

interface SubmissionRoutesOptions {
  stateManager: RoundStateManager;
  sseManager: SSEManager;
  uploadsDir: string;
}

export const submissionRoutes: FastifyPluginAsync<SubmissionRoutesOptions> = async (
  fastify,
  options
) => {
  const { stateManager, sseManager, uploadsDir } = options;

  // POST /api/join - Register participant presence in lobby/building
  fastify.post<{ Body: { clientToken: string; nickname: string } }>(
    '/api/join',
    async (req, reply) => {
      const { clientToken, nickname } = req.body || {};
      if (!clientToken || !nickname || nickname.trim() === '') {
        return reply.code(400).send({ error: 'clientToken and nickname are required' });
      }

      const { nickname: registeredNickname, isNew } = stateManager.registerParticipant(
        clientToken.trim(),
        nickname.trim()
      );

      if (isNew) {
        sseManager.broadcast({
          type: 'PARTICIPANT_JOINED',
          payload: {
            nickname: registeredNickname,
            participantCount: stateManager.getParticipantCount()
          }
        });
      }

      return {
        success: true,
        nickname: registeredNickname,
        participantCount: stateManager.getParticipantCount()
      };
    }
  );

  // POST /api/submissions - Multipart photo upload (max 5 images)
  fastify.post('/api/submissions', async (req, reply) => {
    if (!stateManager.canAcceptSubmissions()) {
      return reply.code(423).send({
        error: 'Submissions are currently locked for this round. Please wait for the next competition!'
      });
    }

    const parts = req.parts();
    let clientToken = '';
    let nickname = '';
    const uploadedFilePaths: string[] = [];

    try {
      for await (const part of parts) {
        if (part.type === 'field') {
          if (part.fieldname === 'clientToken') {
            clientToken = String(part.value || '').trim();
          } else if (part.fieldname === 'nickname') {
            nickname = String(part.value || '').trim();
          }
        } else if (part.type === 'file') {
          if (uploadedFilePaths.length >= 5) {
            // Drain remaining file to avoid unhandled stream error
            part.file.resume();
            continue;
          }

          const fileExt = path.extname(part.filename) || '.jpg';
          const uniqueId = crypto.randomUUID();
          const targetFilename = `${uniqueId}${fileExt}`;
          const targetPath = path.join(uploadsDir, targetFilename);

          await new Promise<void>((resolve, reject) => {
            const writeStream = fs.createWriteStream(targetPath);
            part.file.pipe(writeStream);
            writeStream.on('finish', () => resolve());
            writeStream.on('error', err => reject(err));
          });

          uploadedFilePaths.push(targetPath);
        }
      }

      if (!clientToken) {
        // Clean up uploaded files if client token is missing
        for (const p of uploadedFilePaths) {
          if (fs.existsSync(p)) fs.unlinkSync(p);
        }
        return reply.code(400).send({ error: 'clientToken is required' });
      }

      if (uploadedFilePaths.length === 0) {
        return reply.code(400).send({ error: 'At least one photo must be uploaded' });
      }

      const participant = stateManager.saveSubmission(
        clientToken,
        nickname || 'Builder',
        uploadedFilePaths
      );

      sseManager.broadcast({
        type: 'PARTICIPANT_UPDATED',
        payload: {
          nickname: participant.nickname,
          photoCount: participant.photoPaths.length,
          submitted: participant.submitted
        }
      });

      return {
        success: true,
        nickname: participant.nickname,
        photoCount: participant.photoPaths.length,
        submitted: participant.submitted
      };
    } catch (err: any) {
      // Clean up files on error
      for (const p of uploadedFilePaths) {
        if (fs.existsSync(p)) {
          try {
            fs.unlinkSync(p);
          } catch {
            // ignore
          }
        }
      }
      return reply.code(500).send({ error: err.message || 'Failed to process submission' });
    }
  });

  // GET /api/submissions/:clientToken - Fetch current submission status for a token
  fastify.get<{ Params: { clientToken: string } }>(
    '/api/submissions/:clientToken',
    async (req, reply) => {
      const { clientToken } = req.params;
      const participant = stateManager.getParticipant(clientToken);
      if (!participant) {
        return reply.code(404).send({ error: 'Nie znaleziono uczestnika' });
      }
      return {
        nickname: participant.nickname,
        photoCount: participant.photoPaths.length,
        submitted: participant.submitted,
        photoUrls: participant.photoPaths.map(pth => `/uploads/${path.basename(pth)}`)
      };
    }
  );

  // DELETE /api/submissions - Withdraw or delete a participant's submission
  fastify.delete<{ Body: { clientToken: string } }>(
    '/api/submissions',
    async (req, reply) => {
      const { clientToken } = req.body || {};
      if (!clientToken) {
        return reply.code(400).send({ error: 'clientToken is required' });
      }
      const participant = stateManager.getParticipant(clientToken);
      const nick = participant?.nickname || 'Budowniczy';
      const removed = stateManager.removeSubmission(clientToken);
      if (removed) {
        sseManager.broadcast({
          type: 'PARTICIPANT_UPDATED',
          payload: {
            nickname: nick,
            photoCount: 0,
            submitted: false
          }
        });
      }
      return { success: removed };
    }
  );
};
