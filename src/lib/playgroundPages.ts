import type { Crop, PageSource } from './agent/pageSource';
import type { BuildInput } from '../contract/build';

export type Layout = { start?: boolean; axis?: 'x' | 'y'; cuts?: number[] };
export type Part = { original: number; crop: Crop; part: number; count: number };
const full = { x: 0, y: 0, width: 1, height: 1 };

export function dividePages(pages: BuildInput['pages'], layouts: Record<number, Layout>) {
  const groups: number[][] = [];
  const parts: Part[] = [];
  const manifest: BuildInput['pages'] = [];
  for (const {page_number: original, width, height} of pages) {
    const { start, axis = 'y', cuts = [] } = layouts[original] ?? {};
    const edges = [0, ...cuts, 100];
    for (let i = 0; i < edges.length - 1; i++) {
      const a = edges[i], b = edges[i + 1];
      if (!Number.isInteger(b) || b <= a || b > 100) throw new Error('Invalid page division');
      const crop = axis === 'y' ? { ...full, y: a / 100, height: (b-a) / 100 } : { ...full, x: a / 100, width: (b-a) / 100 };
      const page_number = parts.length + 1;
      if (!groups.length || start || i > 0) groups.push([]);
      groups.at(-1)!.push(page_number);
      parts.push({original, crop, part: i + 1, count: edges.length - 1});
      manifest.push({page_number, width: Math.max(1, Math.round(width * crop.width)), height: Math.max(1, Math.round(height * crop.height))});
    }
  }
  return {parts, groups, manifest};
}

// Every agent tool, including zoom and embedded text, must see only its virtual page.
export function regionSource(source: PageSource, parts: Part[]): PageSource {
  return {
    pageCount: parts.length,
    async render(page, options) {
      const {original, crop} = parts[page - 1];
      const c = options?.crop ?? full;
      if (![c.x,c.y,c.width,c.height].every(Number.isFinite) || c.x < 0 || c.y < 0 || c.width <= 0 || c.height <= 0 ||
          c.x + c.width > 1 || c.y + c.height > 1) throw new Error('Crop outside page region');
      const x = crop.x + crop.width * c.x, y = crop.y + crop.height * c.y;
      const image = await source.render(original, { ...options, crop: {
        x, y, width: Math.min(1 - x, crop.width * c.width), height: Math.min(1 - y, crop.height * c.height),
      } });
      return {...image, page};
    },
    async textItems(page) {
      const {original, crop} = parts[page - 1];
      return (await source.textItems(original)).flatMap(({text,bbox: b}) => {
        if (b.x < crop.x || b.y < crop.y || b.x + b.width > crop.x + crop.width || b.y + b.height > crop.y + crop.height) return [];
        return [{text, bbox: {x:(b.x-crop.x)/crop.width, y:(b.y-crop.y)/crop.height, width:b.width/crop.width, height:b.height/crop.height}}];
      });
    },
    async dispose() { await source.dispose(); },
  };
}

// The presence of a layout (even {}) requests explicit boundaries instead of segmentation.
export function validLayouts(value: unknown, pageCount: number): value is Record<number, Layout> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([page, layout]) => {
    if (!/^[1-9]\d*$/.test(page) || Number(page)>pageCount || !layout ||
        typeof layout !== 'object' || Array.isArray(layout)) return false;
    const {start,axis,cuts} = layout;
    return Object.keys(layout).every(k=>['start','axis','cuts'].includes(k))
      && (start===undefined || typeof start==='boolean')
      && (axis===undefined || axis==='x' || axis==='y')
      && (cuts===undefined || (Array.isArray(cuts) && cuts.length<100 &&
        cuts.every((n:number,i:number)=>Number.isInteger(n) && n>(i ? cuts[i-1] : 0) && n<100)));
  });
}

export function groupLabels(groups:number[][],parts:Part[]) {
  return groups.map(group=>group.map(n=>{
    const part=parts[n-1];
    return part.original+(part.count>1?'.'+part.part:'');
  }).join(', '));
}
