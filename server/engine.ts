// Only this adapter imports the shared TypeScript engine. Node never initializes browser storage.
export { runWindowedExtraction } from '../src/lib/windowed';
export { validateBatch, exportEligibleTransactions } from '../src/contract/validate';
export { renderedSource } from '../src/lib/agent/pageSource';
export { pdfManifest, SUPPORTED } from '../src/lib/pdf';
export { PROVIDERS, setupProblem } from '../src/lib/providers';
export { clampAgentConfig } from '../src/lib/agentConfig';
export { validateProfile } from '../src/lib/profiles';
export { fakeStream } from '../src/lib/fakeStream';
export { buildModel } from '../src/lib/providers';
export { meteredStream, newUsage } from '../src/lib/eval/usage';
export { splitScore } from '../src/lib/splitScore';
export { flatten, valuesOf, equivalent, scoreAnswers } from '../src/lib/playgroundCompare';
export { dividePages, regionSource, validLayouts } from '../src/lib/playgroundPages';
export { fieldLocations } from '../src/lib/fieldRegion';
export { KNOWN_PRICES, priceKey, costUsd } from '../src/lib/eval/pricing';
export { transcribe } from '../src/lib/playgroundApi';
export { erpMapping, mapInvoice } from '../src/lib/erpMapping';
export { callBudget } from '../src/lib/callBudget';
