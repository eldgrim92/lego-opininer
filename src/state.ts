import fs from 'node:fs';
import path from 'node:path';
import type {
  RoundState,
  ParticipantRecord,
  ParticipantSubmission,
  GeminiEvaluationResponse,
  RoundStatusResponse
} from './types.js';

export class RoundStateManager {
  private roundId: string;
  private state: RoundState;
  private prompt: string;
  private language: string;
  private participants: Map<string, ParticipantRecord>;
  private evaluationResult: GeminiEvaluationResponse | null;
  private uploadsDir: string;

  constructor(uploadsDir: string = path.resolve(process.cwd(), 'uploads')) {
    this.uploadsDir = uploadsDir;
    this.roundId = `round-${Date.now()}`;
    this.state = 'LOBBY';
    this.prompt = '';
    this.language = 'pl';
    this.participants = new Map();
    this.evaluationResult = null;
    this.ensureUploadsDir();
  }

  private ensureUploadsDir(): void {
    if (!fs.existsSync(this.uploadsDir)) {
      fs.mkdirSync(this.uploadsDir, { recursive: true });
    }
  }

  public getRoundId(): string {
    return this.roundId;
  }

  public getState(): RoundState {
    return this.state;
  }

  public getPrompt(): string {
    return this.prompt;
  }

  public getLanguage(): string {
    return this.language;
  }

  public setLanguage(lang: string): void {
    if (lang && lang.trim().length > 0) {
      this.language = lang.trim();
    }
  }

  public getEvaluationResult(): GeminiEvaluationResponse | null {
    return this.evaluationResult;
  }

  public startRound(prompt: string, language: string = 'pl'): void {
    this.prompt = prompt.trim();
    this.language = language.trim() || 'pl';
    this.state = 'BUILDING';
    this.evaluationResult = null;
  }

  public canAcceptSubmissions(): boolean {
    return this.state === 'BUILDING';
  }

  public registerParticipant(clientToken: string, requestedNickname: string): { nickname: string; isNew: boolean } {
    const trimmed = requestedNickname.trim() || 'Budowniczy';
    const existing = this.participants.get(clientToken);

    if (existing) {
      if (existing.nickname !== trimmed) {
        existing.nickname = this.resolveUniqueNickname(trimmed, clientToken);
      }
      return { nickname: existing.nickname, isNew: false };
    }

    const uniqueNickname = this.resolveUniqueNickname(trimmed, clientToken);
    const newParticipant: ParticipantRecord = {
      clientToken,
      nickname: uniqueNickname,
      photoPaths: [],
      submitted: false,
      joinedAt: Date.now()
    };

    this.participants.set(clientToken, newParticipant);
    return { nickname: uniqueNickname, isNew: true };
  }

  private resolveUniqueNickname(base: string, currentToken: string): string {
    const existingNames = new Set<string>();
    for (const [token, record] of this.participants.entries()) {
      if (token !== currentToken) {
        existingNames.add(record.nickname.toLowerCase());
      }
    }

    if (!existingNames.has(base.toLowerCase())) {
      return base;
    }

    let suffix = 2;
    while (existingNames.has(`${base} (${suffix})`.toLowerCase())) {
      suffix++;
    }
    return `${base} (${suffix})`;
  }

  public saveSubmission(
    clientToken: string,
    nickname: string,
    newPhotoPaths: string[]
  ): ParticipantRecord {
    if (!this.canAcceptSubmissions()) {
      throw new Error('Runda nie przyjmuje obecnie zgłoszeń');
    }

    if (newPhotoPaths.length > 5) {
      throw new Error('Maksymalnie 5 zdjęć dozwolonych na uczestnika');
    }

    let record = this.participants.get(clientToken);
    if (!record) {
      const reg = this.registerParticipant(clientToken, nickname);
      record = this.participants.get(clientToken)!;
      record.nickname = reg.nickname;
    }

    // Delete existing photos on disk if replaced
    for (const oldPath of record.photoPaths) {
      if (fs.existsSync(oldPath) && !newPhotoPaths.includes(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup failures
        }
      }
    }

    record.photoPaths = [...newPhotoPaths];
    record.submitted = newPhotoPaths.length > 0;
    return record;
  }

  public removeSubmission(clientToken: string): boolean {
    if (!this.canAcceptSubmissions()) {
      throw new Error('Runda nie przyjmuje obecnie modyfikacji zgłoszeń');
    }

    const record = this.participants.get(clientToken);
    if (!record) {
      return false;
    }

    for (const p of record.photoPaths) {
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {
          // ignore cleanup failures
        }
      }
    }

    this.participants.delete(clientToken);
    return true;
  }

  public getParticipant(clientToken: string): ParticipantRecord | undefined {
    return this.participants.get(clientToken);
  }

  public getParticipantCount(): number {
    return this.participants.size;
  }

  public getSubmissionsForEvaluation(): ParticipantSubmission[] {
    const result: ParticipantSubmission[] = [];
    for (const record of this.participants.values()) {
      if (record.submitted && record.photoPaths.length > 0) {
        result.push({
          clientToken: record.clientToken,
          nickname: record.nickname,
          photoPaths: [...record.photoPaths]
        });
      }
    }
    return result;
  }

  public setEvaluating(): void {
    if (this.state !== 'BUILDING') {
      throw new Error(`Nie można rozpocząć oceniania ze stanu ${this.state}`);
    }
    this.state = 'EVALUATING';
  }

  public setEvaluationResult(result: GeminiEvaluationResponse): void {
    this.evaluationResult = result;
    this.state = 'SHOWCASE';
  }

  public setEvaluationFailed(): void {
    this.state = 'BUILDING';
  }

  public resetRound(): void {
    // Purge uploaded files
    try {
      if (fs.existsSync(this.uploadsDir)) {
        const files = fs.readdirSync(this.uploadsDir);
        for (const file of files) {
          if (!file.startsWith('.')) {
            const filePath = path.join(this.uploadsDir, file);
            fs.unlinkSync(filePath);
          }
        }
      }
    } catch {
      // ignore unlink errors
    }

    this.roundId = `round-${Date.now()}`;
    this.state = 'LOBBY';
    this.prompt = '';
    this.language = 'pl';
    this.participants.clear();
    this.evaluationResult = null;
  }

  public getStatus(joinUrl: string, qrDataUrl: string): RoundStatusResponse {
    const participantList = Array.from(this.participants.values()).map(p => ({
      nickname: p.nickname,
      photoCount: p.photoPaths.length,
      submitted: p.submitted,
      photoUrls: p.photoPaths.map(pth => `/uploads/${path.basename(pth)}`)
    }));

    return {
      roundId: this.roundId,
      state: this.state,
      prompt: this.prompt,
      language: this.language,
      participantCount: this.participants.size,
      participants: participantList,
      joinUrl,
      qrDataUrl,
      evaluationResult: this.evaluationResult
    };
  }
}
