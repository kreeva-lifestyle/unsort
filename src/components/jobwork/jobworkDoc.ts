// The white job paper's drawing helper, shared by the job and jobworker
// statements (jobworkImage.ts), the received-by-date paper (receivedImage.ts)
// and the sub-component table (jobworkImageSubs.ts): text laid out top-down
// and replayed on a canvas of the final height.

export const SANS = "-apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
export const W = 760, PAD = 36, SS = 2;
export const C = { ink: '#111827', mid: '#4B5563', soft: '#9CA3AF', line: '#E5E7EB', band: '#F3F4F6', green: '#047857', red: '#B91C1C', amber: '#B45309' };
type Op = (ctx: CanvasRenderingContext2D) => void;

/** Lays text out top-down; ops are replayed on a canvas of the final height. */
export class Doc {
  y = PAD; ops: Op[] = [];
  /** `font`: another face list for this text (the Gujarati notes, jobworkNotesGu.ts). */
  text(s: string, x: number, size: number, weight = 400, color = C.ink, align: CanvasTextAlign = 'left', maxW = W - 2 * PAD, font = SANS) {
    const y = this.y;
    this.ops.push(ctx => {
      ctx.font = `${weight} ${size}px ${font}`; ctx.fillStyle = color; ctx.textAlign = align;
      let t = s;
      while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -2) + '…';
      ctx.fillText(t, x, y);
    });
  }
  rule(color = C.line) { const y = this.y; this.ops.push(ctx => { ctx.fillStyle = color; ctx.fillRect(PAD, y, W - 2 * PAD, 1); }); }
  band(h: number) { const y = this.y; this.ops.push(ctx => { ctx.fillStyle = C.band; ctx.fillRect(PAD, y, W - 2 * PAD, h); }); }
  image(img: HTMLImageElement, x: number, size: number) {
    const y = this.y;
    this.ops.push(ctx => {
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, x, y, size, size);
    });
  }
  render(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    const h = this.y + PAD;
    c.width = W * SS; c.height = h * SS;
    const ctx = c.getContext('2d')!;
    ctx.scale(SS, SS); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, h); ctx.textBaseline = 'alphabetic';
    this.ops.forEach(op => op(ctx));
    return c;
  }
}
