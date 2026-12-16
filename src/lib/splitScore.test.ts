import {expect,it} from 'vitest';
import {buildBatch} from '../contract/build';
import {invoiceInput} from '../contract/fixtures';
import {splitScore} from './splitScore';

const batch=buildBatch(invoiceInput());
const sample=(groups:number[][])=>({
  pages:Array(4).fill(batch.pages[0]),
  documents:groups.map(group=>({...batch.documents[0],page_refs:group.map(page_number=>({...batch.documents[0].page_refs[0],page_number}))})),
});
it('checks ordered page transitions even if the document count matches',()=>{
  const groups=[[1,2],[3,4]];
  expect(splitScore(groups,sample(groups))).toMatchObject({exact:true,correct:3,total:3});
  expect(splitScore(groups,sample([[1],[2,3,4]]))).toMatchObject({exact:false,correct:1,missed:[2,3]});
  expect(splitScore(groups,sample([[1,2,3,4]]))).toMatchObject({missed:[3]});
  expect(splitScore(groups,sample([[1],[2],[3],[4]]))).toMatchObject({missed:[2,4]});
});
it('never rewards dropped pages, duplication, reordering or a failed extraction',()=>{
  for(const groups of [[[1,2],[4]],[[1,2],[2,4]],[[3,4],[1,2]],[]])
    expect(splitScore([[1,2],[3,4]],sample(groups))).toMatchObject({complete:false,correct:0});
  expect(splitScore([[1,2],[3,4]])).toMatchObject({exact:false,correct:0});
  expect(()=>splitScore([[2],[1]])).toThrow();
});
