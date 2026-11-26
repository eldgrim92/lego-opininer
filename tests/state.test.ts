import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { RoundStateManager } from '../src/state.js';

describe('RoundStateManager', () => {
  const testUploadsDir = path.resolve(process.cwd(), 'tests/temp_uploads');
  let state: RoundStateManager;

  beforeEach(() => {
    if (!fs.existsSync(testUploadsDir)) {
      fs.mkdirSync(testUploadsDir, { recursive: true });
    }
    state = new RoundStateManager(testUploadsDir);
  });

  afterEach(() => {
    if (fs.existsSync(testUploadsDir)) {
      fs.rmSync(testUploadsDir, { recursive: true, force: true });
    }
  });

  it('starts in LOBBY state with empty participants', () => {
    expect(state.getState()).toBe('LOBBY');
    expect(state.getParticipantCount()).toBe(0);
    expect(state.canAcceptSubmissions()).toBe(false);
  });

  it('registers participants and handles duplicate nickname collision', () => {
    const reg1 = state.registerParticipant('token-1', 'Patryk');
    expect(reg1.nickname).toBe('Patryk');
    expect(reg1.isNew).toBe(true);

    const reg2 = state.registerParticipant('token-2', 'Patryk');
    expect(reg2.nickname).toBe('Patryk (2)');
    expect(reg2.isNew).toBe(true);

    const reg3 = state.registerParticipant('token-3', 'patryk');
    expect(reg3.nickname).toBe('patryk (3)');

    // Re-registering same token returns existing nickname
    const regRejoin = state.registerParticipant('token-1', 'Patryk');
    expect(regRejoin.nickname).toBe('Patryk');
    expect(regRejoin.isNew).toBe(false);
    expect(state.getParticipantCount()).toBe(3);
  });

  it('transitions state to BUILDING on startRound', () => {
    state.startRound('Build an alien spaceship', 'pl');
    expect(state.getState()).toBe('BUILDING');
    expect(state.getPrompt()).toBe('Build an alien spaceship');
    expect(state.getLanguage()).toBe('pl');
    expect(state.canAcceptSubmissions()).toBe(true);
  });

  it('saves submissions and enforces photo limit of 5', () => {
    state.startRound('Build a castle');

    const fakePhotos = [1, 2, 3, 4, 5, 6].map(i => {
      const p = path.join(testUploadsDir, `p${i}.jpg`);
      fs.writeFileSync(p, `img${i}`);
      return p;
    });

    // 5 photos allowed
    const record = state.saveSubmission('token-1', 'Alice', fakePhotos.slice(0, 5));
    expect(record.submitted).toBe(true);
    expect(record.photoPaths.length).toBe(5);

    // Over 5 photos throws error
    expect(() => {
      state.saveSubmission('token-1', 'Alice', fakePhotos);
    }).toThrow('Maksymalnie 5 zdjęć dozwolonych na uczestnika');
  });

  it('allows removing an existing submission before evaluation', () => {
    state.startRound('Build a castle');
    const fakePhoto = path.join(testUploadsDir, 'p1.jpg');
    fs.writeFileSync(fakePhoto, 'img1');

    state.saveSubmission('token-1', 'Alice', [fakePhoto]);
    expect(state.getParticipant('token-1')?.submitted).toBe(true);
    expect(fs.existsSync(fakePhoto)).toBe(true);

    const removed = state.removeSubmission('token-1');
    expect(removed).toBe(true);
    expect(state.getParticipant('token-1')).toBeUndefined();
    expect(fs.existsSync(fakePhoto)).toBe(false);
  });

  it('idempotently replaces previous photos on resubmission', () => {
    state.startRound('Build a bridge');

    const oldPhoto = path.join(testUploadsDir, 'old.jpg');
    const newPhoto = path.join(testUploadsDir, 'new.jpg');
    fs.writeFileSync(oldPhoto, 'old content');
    fs.writeFileSync(newPhoto, 'new content');

    state.saveSubmission('token-1', 'Bob', [oldPhoto]);
    expect(fs.existsSync(oldPhoto)).toBe(true);

    // Resubmit with new photo
    state.saveSubmission('token-1', 'Bob', [newPhoto]);
    expect(fs.existsSync(oldPhoto)).toBe(false);
    expect(fs.existsSync(newPhoto)).toBe(true);

    const participant = state.getParticipant('token-1');
    expect(participant?.photoPaths).toEqual([newPhoto]);
  });

  it('saves multiple different submissions independently without overwriting', () => {
    state.startRound('Build a castle');

    const photo1 = path.join(testUploadsDir, 'build1.jpg');
    const photo2 = path.join(testUploadsDir, 'build2.jpg');
    fs.writeFileSync(photo1, 'img1');
    fs.writeFileSync(photo2, 'img2');

    // First build submission from device
    state.saveSubmission('token-device-build-1', 'Alice', [photo1]);
    expect(state.getParticipantCount()).toBe(1);

    // Second different build submission from same device (using second token)
    state.saveSubmission('token-device-build-2', 'Bob', [photo2]);
    expect(state.getParticipantCount()).toBe(2);

    const submissions = state.getSubmissionsForEvaluation();
    expect(submissions.length).toBe(2);
    expect(submissions.map(s => s.nickname)).toEqual(['Alice', 'Bob']);
    expect(fs.existsSync(photo1)).toBe(true);
    expect(fs.existsSync(photo2)).toBe(true);
  });

  it('rejects submissions when not in BUILDING state', () => {
    expect(state.getState()).toBe('LOBBY');
    expect(() => {
      state.saveSubmission('token-1', 'Charlie', ['fake.jpg']);
    }).toThrow('Runda nie przyjmuje obecnie zgłoszeń');
  });

  it('handles evaluation state transitions and reset', () => {
    state.startRound('Test Prompt');
    state.registerParticipant('t1', 'Alice');
    const fakePhoto = path.join(testUploadsDir, 'alice.jpg');
    fs.writeFileSync(fakePhoto, 'test');
    state.saveSubmission('t1', 'Alice', [fakePhoto]);

    state.setEvaluating();
    expect(state.getState()).toBe('EVALUATING');
    expect(state.canAcceptSubmissions()).toBe(false);

    state.setEvaluationResult({
      roundSummary: 'Great round!',
      critiques: [
        {
          nickname: 'Alice',
          creativeHighlights: 'Brilliant arches',
          strengths: ['Colors'],
          humorousSuperlative: 'Master Builder'
        }
      ],
      winner: {
        nickname: 'Alice',
        winningReason: 'Best arches',
        awardTitle: 'Champion'
      }
    });

    expect(state.getState()).toBe('SHOWCASE');
    expect(state.getEvaluationResult()?.winner.nickname).toBe('Alice');

    // Reset round
    state.resetRound();
    expect(state.getState()).toBe('LOBBY');
    expect(state.getParticipantCount()).toBe(0);
    expect(state.getEvaluationResult()).toBe(null);
    expect(fs.existsSync(fakePhoto)).toBe(false);
  });
});
