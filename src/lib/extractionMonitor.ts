import type { StreamFn } from '@mariozechner/pi-agent-core';
import { streamSimple } from '@mariozechner/pi-ai';

export interface ContextStats {
  phase: 'segmenting' | 'extracting';
  first: number; last: number; pages: number;
  budget: number; outputLimit: number;
  calls: number; measured: number; input: number; output: number; peak: number;
}

/** One observer per file. Peak measures a single model call, never the sum of overlapping windows. */
export function extractionMonitor(pages: number, report: (stats: ContextStats) => void, base: StreamFn = streamSimple) {
  let active = true;
  let calls = 0, measured = 0, input = 0, output = 0, peak = 0;
  function watch(phase: ContextStats['phase'], window: number[]): StreamFn {
    return async (model, context, options) => {
      const call = ++calls;
      const emit = () => {
        if (active && call === calls) report({ phase, first: window[0], last: window[window.length - 1], pages,
          budget: model.contextWindow, outputLimit: model.maxTokens, calls, measured, input, output, peak });
      };
      emit();
      const stream = await base(model, context, options);
      void stream.result().then(message => {
        const u = message?.usage;
        if (!active || !u) return;
        const prompt = (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
        const completion = u.output ?? 0;
        // Some compatible providers return an all-zero placeholder instead of token counts.
        if (prompt + completion <= 0) return;
        measured++;
        input += prompt;
        output += completion;
        peak = Math.max(peak, prompt + completion);
        emit();
      }, () => { /* The extraction pipeline owns request errors. */ });
      return stream;
    };
  }
  return { watch, stop() { active = false; } };
}
