/** Drafts the message that goes with an offer. Every claim in it comes from the numbers, so nothing is invented. */
export type Tone = 'friendly' | 'direct' | 'short';
export interface PitchFacts { to: string; give: string[]; get: string[]; theirGain: number; theirNeed?: string; iGiveNeed: boolean; fairness: number; myNeed?: string }
const list = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`);
export function pitch(f: PitchFacts, tone: Tone): string {
  const give = list(f.give); const get = list(f.get);
  const why: string[] = [];
  if (f.iGiveNeed && f.theirNeed) why.push(`you could use help at ${f.theirNeed}`);
  if (f.theirGain >= 0.5) why.push(`I have your starting lineup going up about ${f.theirGain.toFixed(1)} points a week`);
  const fair = Math.abs(f.fairness) < 0.05 ? 'The values come out about even.' : f.fairness < -0.05 ? 'By the values I use, you come out ahead.' : '';
  if (tone === 'short') return `${give} for ${get}? ${why.length ? `${why[0][0].toUpperCase()}${why[0].slice(1)}.` : fair}`.trim();
  const reason = why.length ? `${why.join(', and ')}`.replace(/^./, (c) => c.toUpperCase()).concat('. ') : '';
  if (tone === 'direct') return `I’d like to offer ${give} for ${get}. ${reason}${fair} Let me know if you’d want to change anything.`.replace(/ {2,}/g, ' ');
  return `Hey ${f.to}, would you be open to ${give} for ${get}? ${reason}${f.myNeed ? `I’m looking for help at ${f.myNeed}. ` : ''}${fair} Happy to tweak it if you’re close.`.replace(/ {2,}/g, ' ');
}
