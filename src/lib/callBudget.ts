import { costUsd, KNOWN_PRICES, priceKey } from './eval/pricing';
import { buildModel } from './providers';
import type { Settings } from './settings';

// Reserve synchronously so concurrent page calls cannot spend the same balance.
export function callBudget(settings:Settings, limit?:number) {
  const model=buildModel(settings);
  const price=KNOWN_PRICES[priceKey(settings.provider,model.id)];
  const maximum=costUsd({input:model.contextWindow,output:model.maxTokens,requests:1},price);
  let held=0, pending=0, blocked=false;
  return {
    maximum, price,
    get blocked(){ return blocked; },
    get debit(){ return price ? Math.max(0,held) : null; },
    get incomplete(){ return pending>0; },
    reserve(){
      if (limit!=null && (maximum==null || held+maximum>limit+1e-12)) {
        blocked=true;
        throw new Error('budget_exceeded');
      }
      pending++;
      held+=maximum??0;
      // Errors or replies without metering keep the full reserve.
      return (used:{input:number;output:number})=>{
        if (used.input+used.output>0) {
          pending--;
          held+=(costUsd({...used,requests:1},price)??0)-(maximum??0);
        }
      };
    },
  };
}
