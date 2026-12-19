// The chairman's summons at the boardroom table (core/game/boardSummons.ts): the board's minute paper laid in front of
// him, the chairman's words, his replies, then the chairman's answer before he gets up. Same paper as the FA case file
// (FACaseModal) so the boardroom's documents read as one set; club colour on the edge instead of the League's red.
import React, { useState } from 'react';
import { voiceQueue } from '@/audio/voiceQueue';
import type { GameState } from '../../core/types';
import { summonsBrief, summonsReplies } from '../../core/game/boardSummons';

interface Props {
  gameState: GameState;
  onReply: (replyId: string) => string;
  onClose: () => void;
}

export const BoardSummonsModal: React.FC<Props> = ({ gameState, onReply, onClose }) => {
  const [brief] = useState(() => summonsBrief(gameState));
  const [replies] = useState(() => summonsReplies(gameState));
  const [answer, setAnswer] = useState<string | null>(null);
  const club = gameState.clubs[gameState.userClubId];
  // The chairman's opening word, by how the board feels.
  React.useEffect(() => {
    const c = gameState.clubs[gameState.userClubId]?.boardConfidence ?? 50;
    voiceQueue.speakClubSet(c >= 60 ? 'review_happy' : c >= 35 ? 'review_neutral' : 'review_worried', 'Margaret Holloway');
    return () => voiceQueue.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const conf = Math.round(club?.boardConfidence ?? 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="summons-title"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        backgroundColor: 'rgba(12, 14, 20, 0.62)',
        backdropFilter: 'blur(2px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: "'Inter', sans-serif",
      }}
    >
      <div
        style={{
          position: 'relative',
          backgroundColor: '#F6F1E6',
          borderLeft: '10px solid var(--club-primary, #1F3A5A)',
          borderRadius: '4px',
          padding: '28px 38px 26px',
          maxWidth: '620px',
          width: '92%',
          boxShadow: '0 30px 60px rgba(0,0,0,0.5)',
        }}
      >
        <div
          style={{
            fontFamily: "'Barlow Condensed', sans-serif",
            fontWeight: 800,
            fontSize: '12px',
            letterSpacing: '0.16em',
            color: '#5E564C',
            textTransform: 'uppercase',
            marginBottom: '6px',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>
            {club?.name ?? ''} · The boardroom · Matchday {gameState.matchday}
          </span>
          <span style={{ color: conf < 25 ? '#7A1E1A' : conf < 45 ? '#8A5A12' : '#2F5D3A' }}>
            Confidence {conf}%
          </span>
        </div>
        <h2
          id="summons-title"
          style={{
            fontFamily: "'Source Serif 4', serif",
            fontSize: '25px',
            fontWeight: 700,
            margin: '0 0 12px',
            color: '#1B1A17',
          }}
        >
          {brief.title}
        </h2>
        <div style={{ borderLeft: '2px solid #D8CFBF', paddingLeft: '14px', marginBottom: '18px' }}>
          <div
            style={{
              fontSize: '11px',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#8A8073',
              marginBottom: '4px',
            }}
          >
            The chairman
          </div>
          {brief.lines.map((l, i) => (
            <p
              key={i}
              style={{ fontSize: '14.5px', lineHeight: 1.55, color: '#3E3831', margin: '0 0 6px' }}
            >
              {l}
            </p>
          ))}
        </div>
        {answer === null ? (
          <div style={{ display: 'grid', gap: '10px' }}>
            {replies.map((r, i) => (
              <button
                key={r.id}
                onClick={() => setAnswer(onReply(r.id))}
                autoFocus={i === 0}
                style={{
                  textAlign: 'left',
                  background: '#FFFDF8',
                  border: '1px solid #D8CFBF',
                  borderRadius: '4px',
                  padding: '12px 14px',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
                onMouseEnter={(e) =>
                  (e.currentTarget.style.borderColor = 'var(--club-primary, #1F3A5A)')
                }
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = '#D8CFBF')}
              >
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: '14.5px',
                    color: '#1B1A17',
                    marginBottom: '3px',
                  }}
                >
                  “{r.text}”
                </div>
                <div style={{ fontSize: '13px', color: '#5E564C', lineHeight: 1.45 }}>
                  {r.effect}
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div>
            <p
              style={{
                fontFamily: "'Source Serif 4', serif",
                fontSize: '17px',
                lineHeight: 1.5,
                color: '#1B1A17',
                margin: '0 0 16px',
              }}
            >
              “{answer}”
            </p>
            <button
              onClick={onClose}
              autoFocus
              style={{
                background: 'var(--club-primary, #1F3A5A)',
                color: '#fff',
                border: 'none',
                borderRadius: '4px',
                padding: '10px 18px',
                cursor: 'pointer',
                fontFamily: "'Barlow Condensed', sans-serif",
                fontWeight: 700,
                fontSize: '15px',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              Leave the boardroom
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
