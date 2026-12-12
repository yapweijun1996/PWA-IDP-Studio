// The browser side of the runner: reads one test file with the app's real extraction pipeline (segmentation, tools, validation).
import { runWindowedExtraction } from '../windowed';
import { pageManifest } from '../pdf';
import { sha256 } from '../hash';
import type { MediaType } from '../../contract/types';
import type { Settings } from '../settings';
import type { ModelReply } from './score';
import type { PredictedDoc } from './align';
import type { EvalUsage } from './run';
import { meteredStream } from './usage';

export async function readCase(file: File, settings: Settings, usage: EvalUsage, signal: AbortSignal): Promise<PredictedDoc[]> {
  const id = `eval_${crypto.randomUUID()}`;
  const result = await runWindowedExtraction({
    batchId: id, createdAt: new Date().toISOString(), signal, settings, blob: file,
    file: { file_id: id, filename: file.name, media_type: file.type as MediaType, sha256: await sha256(file), size: file.size },
    manifest: await pageManifest(file), streamFn: meteredStream(usage),
  });
  return result.results.map(r => ({ pages: r.pages, output: r.output as ModelReply | null, error: r.error }));
}
