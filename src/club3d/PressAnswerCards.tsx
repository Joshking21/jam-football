// The coach's answer at the press room's top table (pressPeople.ts asks, this answers): the reporter's question and
// the three ways he can take it, picked with 1-3 or a click. The cards rise in a beat after the question starts, so
// the reporter is heard first. Styled as the room's caption, not a dialog box.
import React, { useEffect, useState } from 'react';
import type { AskedQuestion } from './pressQuestions';

export const PressAnswerCards: React.FC<{
  ask: AskedQuestion;
  onAnswer: (index: number) => void;
}> = ({ ask, onAnswer }) => {
  const answers = ask.question?.answers ?? [];
  const [shown, setShown] = useState(false);

  useEffect(() => {
    setShown(false);
    const t = window.setTimeout(() => setShown(true), Math.min(2600, 900 + ask.text.length * 18));
    return () => window.clearTimeout(t);
  }, [ask]);

  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      const i = Number(e.key) - 1;
      if (i >= 0 && i < answers.length) {
        e.preventDefault();
        e.stopImmediatePropagation();
        onAnswer(i);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [shown, answers.length, onAnswer]);

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: '132px',
        transform: 'translateX(-50%)',
        width: 'min(980px, calc(100vw - 48px))',
        pointerEvents: 'auto',
        fontFamily: 'Inter, sans-serif',
        color: '#F3F6FB',
      }}
    >
      <div
        style={{
          background: 'rgba(10, 14, 22, 0.9)',
          borderLeft: '3px solid var(--club-secondary, #F2B705)',
          borderRadius: '3px',
          padding: '10px 18px 12px',
          boxShadow: '0 6px 22px rgba(0, 0, 0, 0.45)',
        }}
      >
        <div
          style={{
            fontSize: '10.5px',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: '#9AA6B8',
            marginBottom: '4px',
          }}
        >
          {ask.journalist.name} · {ask.journalist.outlet}
          {ask.pending && (
            <span style={{ color: 'var(--club-secondary, #F2B705)' }}> · on the record</span>
          )}
        </div>
        <div style={{ fontSize: '15px', lineHeight: 1.4 }}>“{ask.text}”</div>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${answers.length}, 1fr)`,
          gap: '8px',
          marginTop: '8px',
          opacity: shown ? 1 : 0,
          transform: shown ? 'translateY(0)' : 'translateY(10px)',
          transition: 'opacity 320ms ease, transform 320ms cubic-bezier(.2,.7,.2,1)',
          pointerEvents: shown ? 'auto' : 'none',
        }}
      >
        {answers.map((a, i) => (
          <button
            key={a.id}
            onClick={() => onAnswer(i)}
            className="press-answer-card"
            style={{
              textAlign: 'left',
              background: 'rgba(16, 22, 34, 0.92)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: '3px',
              padding: '9px 12px 10px',
              color: '#E8EDF5',
              cursor: 'pointer',
              font: 'inherit',
              display: 'flex',
              gap: '10px',
              alignItems: 'flex-start',
            }}
          >
            <span
              style={{
                flex: '0 0 auto',
                width: '20px',
                height: '20px',
                lineHeight: '20px',
                textAlign: 'center',
                borderRadius: '2px',
                fontSize: '11px',
                fontWeight: 700,
                background: 'rgba(255,255,255,0.08)',
                color: '#C9D2DF',
              }}
            >
              {i + 1}
            </span>
            <span>
              <span
                style={{
                  display: 'block',
                  fontSize: '10px',
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  color: 'var(--club-secondary, #F2B705)',
                  marginBottom: '3px',
                }}
              >
                {a.tone}
              </span>
              <span style={{ fontSize: '13px', lineHeight: 1.35 }}>{a.text}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
