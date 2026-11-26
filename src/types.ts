export type RoundState = 'LOBBY' | 'BUILDING' | 'EVALUATING' | 'SHOWCASE';

export interface ParticipantRecord {
  clientToken: string;
  nickname: string;
  photoPaths: string[];
  submitted: boolean;
  joinedAt: number;
}

export interface ParticipantSubmission {
  clientToken: string;
  nickname: string;
  photoPaths: string[];
}

export interface BuilderCritique {
  nickname: string;
  creativeHighlights: string;
  strengths: string[];
  humorousSuperlative: string;
}

export interface WinnerDeclaration {
  nickname: string;
  winningReason: string;
  awardTitle: string;
}

export interface GeminiEvaluationResponse {
  roundSummary: string;
  critiques: BuilderCritique[];
  winner: WinnerDeclaration;
}

export type ServerEvent =
  | {
      type: 'ROUND_STATE_CHANGED';
      payload: {
        roundId: string;
        state: RoundState;
        prompt: string;
        language: string;
        participantCount: number;
      };
    }
  | {
      type: 'PARTICIPANT_JOINED';
      payload: {
        nickname: string;
        participantCount: number;
      };
    }
  | {
      type: 'PARTICIPANT_UPDATED';
      payload: {
        nickname: string;
        photoCount: number;
        submitted: boolean;
      };
    }
  | {
      type: 'EVALUATION_COMPLETED';
      payload: GeminiEvaluationResponse;
    }
  | {
      type: 'EVALUATION_FAILED';
      payload: {
        error: string;
        retryable: boolean;
      };
    };

export interface RoundStatusResponse {
  roundId: string;
  state: RoundState;
  prompt: string;
  language: string;
  participantCount: number;
  participants: Array<{
    nickname: string;
    photoCount: number;
    submitted: boolean;
    photoUrls: string[];
  }>;
  joinUrl: string;
  qrDataUrl: string;
  evaluationResult: GeminiEvaluationResponse | null;
}
