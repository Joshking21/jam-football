// The inbox on the coach's phone (playtest 18 Dec, brief §5): laid exactly over the Blender phone's display
// (models/office/smartphone.glb, ClubScene.updatePhone) when the inbox opens at the desk. A messaging app: the club's
// threads (board, players and agents, medical, scouting, press, Theo), filters, and a conversation view with the
// same actions as the desk inbox (open talks, acknowledge, file away).
import React, { useMemo, useState } from 'react';
import { useStore } from '../../state/store';
import type { InboxItem } from '../../core/types';

type Filter = 'All' | 'Action' | 'Board' | 'Players' | 'Medical' | 'Scouting' | 'Press';
const FILTERS: Filter[] = ['All', 'Action', 'Board', 'Players', 'Medical', 'Scouting', 'Press'];

function sender(item: InboxItem): { name: string; role: string; colour: string; initials: string } {
  const id = item.id;
  if (item.kind === 'Board' || id.includes('board'))
    return { name: 'The Board', role: 'Chair, Board of Directors', colour: '#1F4FBF', initials: 'BD' };
  if (id.includes('agent') || id.includes('contract'))
    return { name: 'Agent', role: 'Licensed representative', colour: '#C98A12', initials: 'AG' };
  if (id.includes('discipline') || id.includes('warning'))
    return { name: 'Discipline', role: 'League office', colour: '#C42B2B', initials: 'DC' };
  if (item.kind === 'Medical' || id.includes('physio'))
    return { name: 'Medical', role: 'Head physio', colour: '#1E7B3C', initials: 'MD' };
  if (item.kind === 'Transfer' || id.includes('scout'))
    return { name: 'Scouting', role: 'Chief scout', colour: '#5E574E', initials: 'SC' };
  if (id.includes('theo') || (item.kind as string) === 'Assistant')
    return { name: 'Theo Vance', role: 'Assistant coach', colour: '#0B1F3A', initials: 'TV' };
  if (item.kind === 'Player' || id.includes('player'))
    return { name: 'Squad', role: 'First team', colour: '#6B3FA0', initials: 'SQ' };
  return { name: 'Press office', role: 'Media', colour: '#7A7062', initials: 'PR' };
}

function matches(item: InboxItem, f: Filter): boolean {
  const s = sender(item).name;
  switch (f) {
    case 'Action':
      return Boolean(item.action) || !item.read;
    case 'Board':
      return s === 'The Board';
    case 'Players':
      return s === 'Squad' || s === 'Agent';
    case 'Medical':
      return s === 'Medical';
    case 'Scouting':
      return s === 'Scouting';
    case 'Press':
      return s === 'Press office' || s === 'Discipline';
    default:
      return true;
  }
}

const CLOCK: Record<string, string> = {
  monday_morning: '09:30',
  wednesday_afternoon: '14:30',
  friday_evening: '19:00',
  matchday: '13:45',
};

export const PhoneInbox: React.FC = () => {
  const gameState = useStore((s) => s.gameState);
  const clubBeat = useStore((s) => s.clubBeat);
  const markInboxRead = useStore((s) => s.markInboxRead);
  const openConversationModal = useStore((s) => s.openConversationModal);
  const showToast = useStore((s) => s.showToast);
  const [filter, setFilter] = useState<Filter>('All');
  const [openId, setOpenId] = useState<string | null>(null);
  const items = gameState?.inbox ?? [];
  const shown = useMemo(
    () => [...items].sort((a, b) => b.matchday - a.matchday).filter((i) => matches(i, filter)),
    [items, filter],
  );
  if (!gameState) return null;
  const club = gameState.clubs[gameState.userClubId];
  const unread = items.filter((i) => !i.read).length;
  const open = openId ? items.find((i) => i.id === openId) ?? null : null;

  return (
    <div className="phone-app">
      <style>{`
        .phone-app { position:absolute; inset:0; display:flex; flex-direction:column; background:#0c1016; color:#eef1f5;
          font-family:'Inter',system-ui,sans-serif; overflow:hidden; border-radius:inherit; }
        .phone-status { display:flex; align-items:center; justify-content:space-between; padding:10px 18px 4px;
          font-size:12px; font-weight:600; letter-spacing:0.02em; color:#f4f6f8; }
        .phone-status .r { display:flex; align-items:center; gap:6px; }
        .phone-bars { display:flex; align-items:flex-end; gap:1.5px; height:10px; }
        .phone-bars i { width:3px; background:#f4f6f8; border-radius:1px; display:block; }
        .phone-batt { width:20px; height:10px; border:1.5px solid #f4f6f8; border-radius:3px; position:relative; }
        .phone-batt::after { content:''; position:absolute; left:1.5px; top:1.5px; bottom:1.5px; width:68%; background:#f4f6f8; border-radius:1px; }
        .phone-head { padding:10px 18px 8px; }
        .phone-app .phone-head h2 { font:700 28px/1.05 'Inter',system-ui,sans-serif; margin:0 0 2px; letter-spacing:-0.01em; text-transform:none; color:#fff; }
        .phone-head small { color:#8d97a3; font-size:12px; }
        .phone-chips { display:flex; gap:6px; padding:4px 14px 10px; overflow-x:auto; scrollbar-width:none; }
        .phone-chips::-webkit-scrollbar { display:none; }
        .phone-chips button { flex:none; border:1px solid #273140; background:#141a22; color:#aeb7c2; border-radius:14px;
          padding:5px 11px; font-size:12px; font-weight:600; cursor:pointer; }
        .phone-chips button.on { background:var(--club-secondary,#F2B705); border-color:transparent; color:#111; }
        .phone-list { flex:1; overflow-y:auto; border-top:1px solid #1a212b; }
        .phone-row { display:flex; gap:11px; padding:11px 16px; border-bottom:1px solid #161c25; cursor:pointer; align-items:flex-start; }
        .phone-row:hover { background:#121821; }
        .phone-av { flex:none; width:38px; height:38px; border-radius:50%; display:flex; align-items:center; justify-content:center;
          font:700 13px/1 'Barlow Condensed',sans-serif; letter-spacing:0.04em; color:#fff; }
        .phone-row .t { flex:1; min-width:0; }
        .phone-row .top { display:flex; justify-content:space-between; gap:8px; font-size:13px; }
        .phone-row .top b { font-weight:700; }
        .phone-row .top span { color:#7e8894; font-size:11px; flex:none; }
        .phone-row .subj { font-size:13px; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .phone-row .snip { font-size:12px; color:#8d97a3; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .phone-row.unread .subj { font-weight:700; color:#fff; }
        .phone-dot { width:8px; height:8px; border-radius:50%; background:var(--club-secondary,#F2B705); margin-top:6px; flex:none; }
        .phone-empty { padding:40px 22px; text-align:center; color:#8d97a3; font-size:13px; }
        .phone-thread-head { display:flex; align-items:center; gap:10px; padding:8px 12px 10px; border-bottom:1px solid #1a212b; }
        .phone-back { border:none; background:none; color:var(--club-secondary,#F2B705); font-size:22px; line-height:1; cursor:pointer; padding:2px 6px; }
        .phone-thread-head b { display:block; font-size:14px; }
        .phone-thread-head small { color:#8d97a3; font-size:11px; }
        .phone-thread { flex:1; overflow-y:auto; padding:14px 14px 8px; display:flex; flex-direction:column; gap:8px; }
        .phone-day { align-self:center; font-size:11px; color:#7e8894; letter-spacing:0.06em; text-transform:uppercase; margin-bottom:4px; }
        .phone-bubble { align-self:flex-start; max-width:88%; background:#1b2330; border-radius:16px 16px 16px 4px; padding:10px 12px;
          font-size:13px; line-height:1.42; color:#e6eaef; white-space:pre-wrap; }
        .phone-bubble b { display:block; margin-bottom:4px; color:#fff; }
        .phone-acts { display:flex; gap:8px; padding:10px 12px 16px; border-top:1px solid #1a212b; }
        .phone-acts button { flex:1; border-radius:18px; padding:9px 10px; font-size:13px; font-weight:700; cursor:pointer; }
        .phone-acts .p { background:var(--club-secondary,#F2B705); color:#111; border:none; }
        .phone-acts .g { background:transparent; color:#cfd6de; border:1px solid #2b3542; }
      `}</style>
      <div className="phone-status">
        <span>{CLOCK[clubBeat ?? ''] ?? '09:30'}</span>
        <span className="r">
          <span style={{ fontSize: 11, color: '#c9d0d8' }}>{club?.code ?? ''}</span>
          <span className="phone-bars">
            <i style={{ height: 4 }} />
            <i style={{ height: 6 }} />
            <i style={{ height: 8 }} />
            <i style={{ height: 10 }} />
          </span>
          <span className="phone-batt" />
        </span>
      </div>
      {!open ? (
        <>
          <div className="phone-head">
            <h2>Messages</h2>
            <small>
              {club?.name ?? ''} · {unread > 0 ? `${unread} unread` : 'all read'}
            </small>
          </div>
          <div className="phone-chips">
            {FILTERS.map((f) => (
              <button key={f} type="button" className={f === filter ? 'on' : ''} onClick={() => setFilter(f)}>
                {f}
              </button>
            ))}
          </div>
          <div className="phone-list">
            {shown.length === 0 && <div className="phone-empty">Nothing here. Quiet week.</div>}
            {shown.map((item) => {
              const s = sender(item);
              return (
                <div
                  key={item.id}
                  className={`phone-row${item.read ? '' : ' unread'}`}
                  onClick={() => {
                    setOpenId(item.id);
                    markInboxRead(item.id);
                  }}
                >
                  <div className="phone-av" style={{ background: s.colour }}>
                    {s.initials}
                  </div>
                  <div className="t">
                    <div className="top">
                      <b>{s.name}</b>
                      <span>MD {item.matchday}</span>
                    </div>
                    <div className="subj">{item.title}</div>
                    <div className="snip">{item.body}</div>
                  </div>
                  {!item.read && <span className="phone-dot" />}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="phone-thread-head">
            <button type="button" className="phone-back" aria-label="Back" onClick={() => setOpenId(null)}>
              {'‹'}
            </button>
            <div className="phone-av" style={{ background: sender(open).colour, width: 32, height: 32 }}>
              {sender(open).initials}
            </div>
            <div>
              <b>{sender(open).name}</b>
              <small>{sender(open).role}</small>
            </div>
          </div>
          <div className="phone-thread">
            <div className="phone-day">Matchday {open.matchday}</div>
            <div className="phone-bubble">
              <b>{open.title}</b>
              {open.body}
            </div>
          </div>
          <div className="phone-acts">
            {open.action?.type === 'conversation' ? (
              <button type="button" className="p" onClick={() => openConversationModal()}>
                Open talks
              </button>
            ) : (
              <button
                type="button"
                className="p"
                onClick={() => {
                  markInboxRead(open.id);
                  showToast('Message acknowledged.', 'info');
                  setOpenId(null);
                }}
              >
                Acknowledge
              </button>
            )}
            <button
              type="button"
              className="g"
              onClick={() => {
                showToast('Message filed.', 'info');
                setOpenId(null);
              }}
            >
              File away
            </button>
          </div>
        </>
      )}
    </div>
  );
};
