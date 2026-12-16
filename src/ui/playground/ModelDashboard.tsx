import { useState } from 'react';
import { Button, Card, Field, Notice, Segmented, Select } from '../../ds';
import { useLocale } from '../../ds/locale';
import stress from '../../lib/stressBenchmark.json';
import benchmark from '../../lib/complexBenchmark.json';
import { modelMetrics, type HistoryEntry } from '../../lib/playgroundReports';
import { downloadJSON, serializeJSON } from '../../lib/jsonExport';

export function ModelDashboard({entries}:{entries:HistoryEntry[]}){
  const {t}=useLocale();
  const [source,choose]=useState(entries.length?'history':'sample');
  const [filter,setFilter]=useState('all');
  const sample=source!=='history';
  const local=entries.filter(e=>filter==='all'||e.kind===filter);
  const groups=modelMetrics(source==='stress'?stress:sample?benchmark:local);
  const maxTime=Math.max(...groups.map(g=>g.secondsPerFile??0),0)||1;
  const maxPrice=Math.max(...groups.map(g=>g.usdPerFile??0),0)||1;
  const pct=(ratio:number|null)=>ratio==null?'—':(ratio*100).toFixed(1)+'%';
  const price=(n:number|null)=>n==null?'—':'$'+n.toFixed(6);
  return <div className="pg-stack pg-dashboard">
    <Card className="pg-stack">
      <div className="ds-row ds-row-between">
        <h2>{t('Model performance','模型表现')}</h2>
        <Button disabled={!groups.length} onClick={()=>downloadJSON('model-metrics.json',serializeJSON({
          source:source==='stress'?'stress-2026-12-16':sample?'complex-2026-12-16':'browser',filter:sample?'all':filter,groups,
        }))}>{t('Download metrics','下载指标')}</Button>
      </div>
      <div className="ds-row ds-row-between">
        <Segmented label={t('Dashboard source','仪表盘来源')} value={source} onChange={choose} options={[
          {value:'history',label:t('My history','我的历史')},{value:'sample',label:t('Sample benchmark','示例实测')},{value:'stress',label:t('100 forms','100 份单据')}]}/>
        {!sample && <Field label={t('Test type','测试类型')}><Select value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="all">{t('All tests','全部测试')}</option>
          <option value="single">{t('Single file','单文件')}</option>
          <option value="batch">{t('Batch tests','批量测试')}</option>
          <option value="compare">{t('Compare','对比')}</option>
        </Select></Field>}
      </div>
      <small>{source==='stress'?t('16 Dec 2026 · 96 PrintForm PDFs and four ImageGen photos per model. Scores cover reference fields only.','2026 年 12 月 16 日 · 每个模型实测 96 份 PrintForm PDF 和 4 张 ImageGen 图片。分数只覆盖预设字段。'):sample?t('16 Dec 2026 · Three synthetic forms per model, one run each. This snapshot is separate from your history.','2026 年 12 月 16 日 · 每个模型实测三份合成单据，每份一次。示例与个人记录分开统计。'):
        t('Last 30 local model summaries. Compare models on the same inputs for meaningful results.','本机最近 30 条模型摘要。建议使用相同单据对比不同模型。')}</small>
    </Card>
    {!groups.length && <Notice>{t('No matching runs. Run tests with reference answers or view the sample benchmark.','暂无匹配记录。可运行带答案的测试或查看示例实测。')}</Notice>}
    <div className="pg-metrics">
      {groups.map(g=><Card key={g.model} className="pg-stack">
        <strong>{g.model}</strong>
        <small>{g.files} {t('files','份文件')} · {g.calls} {t('calls','次调用')} · {g.scored} {t('scored files','份已评分')}</small>
        <div className="ds-row ds-row-between"><span>{t('Reference accuracy','参考答案命中率')}</span><strong>{pct(g.accuracy)}</strong></div>
        {g.accuracy!=null && <progress aria-label={t('Reference accuracy','参考答案命中率')} max={1} value={g.accuracy}/>}
        <small>{g.correct}/{g.total} {t('checks','项核对')} · {t('Failed','失败')} {g.failed} · {t('Count mismatches','笔数不符')} {g.mismatches}</small>
        <div className="ds-row ds-row-between"><span>{t('Mean time per file','平均每份耗时')}</span><strong>{g.secondsPerFile==null?'—':g.secondsPerFile.toFixed(2)+' s'}</strong></div>
        {g.secondsPerFile!=null && <progress aria-label={t('Time','耗时')} value={g.secondsPerFile} max={maxTime}/>}
        <div className="ds-row ds-row-between"><span>{t('Est. USD per priced file','每份预估费用（美元）')}</span><strong>{price(g.usdPerFile)}</strong></div>
        {g.usdPerFile!=null && <progress aria-label={t('Estimated cost','预估费用')} value={g.usdPerFile} max={maxPrice}/>}
        <small>{t('Known total','已知费用合计')} {price(g.unknown===g.files?null:g.usd)} · {t('Unpriced files','未计价文件')} {g.unknown}</small>
      </Card>)}
    </div>
    <small>{t('Accuracy counts matching checks across scored files. Time includes failed attempts. Cost excludes unpriced files. Time and cost bars are relative to the largest displayed value.','命中率按已评分文件中的核对项加权。耗时包含失败尝试，费用排除未计价文件。耗时和费用条以当前显示的最大值为基准。')}</small>
  </div>;
}
