// The first-frame splash in index.html (night ground, floodlights coming on) is driven from here: each stage turns on
// one more bank, done() lights the last and fades it into whatever is underneath.
type Splash = { stage(n: number): void; done(): void };
const splash = (): Splash | undefined =>
  typeof window !== 'undefined' ? (window as unknown as { __splash?: Splash }).__splash : undefined;

/** 2 = game code running, 3 = the title's 3D club is loading. */
export function splashStage(n: number) {
  splash()?.stage(n);
}

export function splashDone() {
  splash()?.done();
}
