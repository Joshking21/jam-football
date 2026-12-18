// Matchday in the club: the ground filling up next door. The crowd bed (crowd/ambience_calm) loops quietly, loudest in
// the tunnel, softer outside, a murmur through the corridor walls, gone elsewhere and on other days.
import { audioEngine } from '../audio';
import type { RoomId } from './types';

const LEVEL: Partial<Record<RoomId, number>> = { tunnel: 0.55, exterior: 0.22, corridor: 0.08, dressing: 0.05 };

export class MatchdayHum {
  private src: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private starting = false;

  update(matchday: boolean, room: RoomId) {
    const want = matchday ? (LEVEL[room] ?? 0) : 0;
    const ctx = audioEngine.getContext();
    if (!ctx) return;
    if (want > 0 && !this.src && !this.starting) void this.start(ctx);
    if (this.gain) this.gain.gain.setTargetAtTime(Math.max(0.0001, want), ctx.currentTime, 0.6);
  }

  private async start(ctx: AudioContext) {
    this.starting = true;
    const buf = await audioEngine.loadBuffer('crowd/ambience_calm.mp3');
    const bus = audioEngine.getBusGain('crowd') ?? audioEngine.getBusGain('master');
    this.starting = false;
    if (!buf || !bus || this.src) return;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.connect(bus);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.connect(g);
    s.start();
    this.src = s;
    this.gain = g;
  }

  dispose() {
    try {
      this.src?.stop();
    } catch {
      // already stopped
    }
    this.src?.disconnect();
    this.gain?.disconnect();
    this.src = null;
    this.gain = null;
  }
}
