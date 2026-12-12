// The extraction pipeline does not report tokens, so the runner wraps the model stream and adds up each reply's usage.
import type { StreamFn } from '@mariozechner/pi-agent-core';
import { streamSimple } from '@mariozechner/pi-ai';
import { emptyUsage, type EvalUsage } from './run';

/** Returns a stream function that behaves like `base` and adds every finished reply's tokens to `usage`. Input counts cached tokens too (the provider reports them apart, e.g. Anthropic prompt caching), so cost is not understated; cache reads are really cheaper, so cost is a slight overestimate there. A failed request still counts as a request. */
export function meteredStream(usage: EvalUsage, base: StreamFn = streamSimple): StreamFn {
  return async (model, context, options) => {
    const stream = await base(model, context, options);
    usage.requests++;
    void stream.result().then(message => { const u = message?.usage; usage.input += (u?.input ?? 0) + (u?.cacheRead ?? 0) + (u?.cacheWrite ?? 0); usage.output += message?.usage?.output ?? 0; }, () => { /* the pipeline reports the failure itself */ });
    return stream;
  };
}
export const newUsage = emptyUsage;
