/** Which bucket a play falls in, for looking up what an average player does with it. */
const cut = (v, edges) => { let i = 0; while (i < edges.length && v > edges[i]) i++; return i; };
export const passBucket = (air, yl) => `${cut(air, [-1, 4, 9, 14, 19, 29])}|${cut(yl, [5, 10, 20, 40])}`;
export const runBucket = (yl, scramble) => (scramble ? `s${cut(yl, [10, 25])}` : `r${cut(yl, [1, 2, 5, 10, 20, 50])}`);
