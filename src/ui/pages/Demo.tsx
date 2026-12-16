import { useState } from 'react';
import type { Batch } from '../../contract/types';
import { AppShell, Badge, Button, Card, Dialog, Icon, Notice, PageHeader, Spinner } from '../../ds';
import { useLocale } from '../../ds/locale';
import { useMobile } from '../../ds/useMobile';
import { DisplayControls } from '../DisplayControls';
import { createDemoDocument, fixtures } from '../demo/documents';
import { samples, type Sample } from '../demo/catalog';
import { navItems } from '../nav';
import type { Route } from '../useHash';
import { SamplePreview } from './SamplePreview';
import { SplitDemo } from './SplitDemo';
import { Match } from './Match';
import { Workspace } from './Workspace';

export function useDemoSession() {
  const [docs, setDocs] = useState<Batch[]>([]);
  const [started, setStarted] = useState<Sample['id'][]>([]);
  const [split, setSplit] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reset, setReset] = useState(0);
  const [loading, setLoading] = useState(false);
  async function start(sample: Sample) {
    setStarted(ids => [...ids, sample.id]);
    if (docs.length) return;
    setLoading(true);
    try { setDocs(await Promise.all(samples.map(item => createDemoDocument(fixtures[item.id])))); }
    catch { setFailed(true); }
    finally { setLoading(false); }
  }
  function restart() {
    setDocs([]); setStarted([]); setSplit(false); setFailed(false); setReset(n => n + 1);
  }
  return { docs, setDocs, started, start, split, setSplit, failed, setFailed, reset, setReset, restart, loading };
}

export function Demo({ route, session }: { route: Extract<Route, { name: 'demo' }>; session: ReturnType<typeof useDemoSession> }) {
  const { t, zh } = useLocale();
  const { started, split, setSplit, start, loading } = session;
  if (!split && 'tab' in route && route.tab === 'split') {
    return <AppShell brand="IDP Studio" right={<DisplayControls />} items={navItems('sample-preview', 0, zh)}>
      <section className="studio-page ds-sheet">
        <PageHeader title={t('Split deliveries and invoices','分批送货与开票')}
          description={t('Compare two deliveries and two invoices for ten lamps on order PO-4021.', '核对采购单 PO-4021 中十盏灯的两次送货和两张发票。')} />
        <div><Button variant="primary" onClick={() => setSplit(true)}>{t('Proceed','开始核对')}</Button></div>
      </section>
    </AppShell>;
  }
  if (loading) return <Spinner label={t('Opening samples…','正在加载示例…')} />;
  const selected = 'sample' in route ? route.sample : samples[0];
  if ('sample' in route ? !started.includes(selected.id) : !started.length && !split) {
    return <SamplePreview key={selected.id} selected={selected} onStart={() => {
      if ('tab' in route && route.tab === 'workspace') location.hash = selected.href;
      void start(selected);
    }} />;
  }
  return <DemoReview route={route} session={session} />;
}

function DemoReview({ route, session }: { route: Extract<Route, { name: 'demo' }>; session: ReturnType<typeof useDemoSession> }) {
  const mobile = useMobile();
  const { t, zh } = useLocale();
  const { docs, setDocs, failed, reset, setReset, setFailed, started, restart } = session;
  const [confirm, setConfirm] = useState(false);
  if (failed) return <Notice tone="error">{t('Could not open samples.', '无法加载示例。')} <a href="#/">{t('Home','首页')}</a></Notice>;
  if (!docs.length && 'tab' in route && route.tab === 'split') return <AppShell brand="IDP Studio" items={navItems('demo-split', 0, zh)} right={<DisplayControls />}><SplitDemo /></AppShell>;
  if (!docs.length) return <SamplePreview selected={samples[0]} onStart={() => void session.start(samples[0])} />;
  const tab = 'tab' in route ? route.tab : undefined;
  const selected = 'sample' in route ? route.sample : undefined;
  const rows = samples.map((sample, i) => ({
    sample, doc: docs[i], fixture: fixtures[sample.id],
    started: started.includes(sample.id),
    issues: docs[i].issues.filter(issue => issue.status === 'open').length,
    approved: docs[i].transactions[0].status === 'approved',
  }));
  const pending = rows.filter(row => !row.approved);
  const index = samples.findIndex(sample => sample === selected);
  const current = rows[index];
  const save = (next: Batch) => setDocs(prev => prev.map((doc,i) => i === index ? next : doc));
  const title = tab === 'review' ? t('Review Queue','待审核') : tab === 'documents' ? t('Documents','文件库') : t('Sample workspace','演示工作区');
  const list = tab === 'review' ? pending : rows;
  return <AppShell brand="IDP Studio" items={navItems(tab ? 'demo-' + tab : 'demo', pending.length, zh)} right={<DisplayControls />}
    footer={t('Sample data only','仅使用示例数据')}>
    {current ? <Workspace key={current.sample.id + reset} doc={current.doc} onSaved={save} demo={{
      sample: current.sample, approvedCount: docs.length - pending.length, next: pending.find(r => r !== current)?.sample.href, original: current.fixture.original, hints: current.fixture.hints,
      startCollapsed: mobile, reset: () => {
        void createDemoDocument(current.fixture).then(next => { save(next); setReset(n => n + 1); }).catch(() => setFailed(true));
      },
    }} /> : <section className="studio-page ds-sheet">
      <div className="demo-banner"><Badge tone="info">{t('Demo mode','演示模式')}</Badge>
        <span>{t('Practice progress stays in this tab until reload.', '练习进度会保留在此标签页，刷新后清空。')}</span>
        <a href="#/">{t('Exit demo','退出演示')}</a>
      </div>
      {tab === 'split' ? <SplitDemo /> : tab === 'match' ? <Match demo docs={docs} /> : <>
        <PageHeader title={title} description={t('Review three documents for order PO-2084, then compare their quantities and prices.','核对采购单 PO-2084 的三份单据，再比对数量和价格。')}
          actions={<a className="studio-upload-link" href="#/demo/match">{t('Three-way match','三单匹配')} →</a>} />
        {tab === 'workspace' && <div className="demo-progress">
          <a href="#/demo/documents"><strong>3</strong>{t('Documents','演示单据')}</a>
          <a href="#/demo/review"><strong>{pending.length}</strong>{t('Pending review','待审核')}</a>
          <a href={pending[0]?.sample.href ?? '#/demo/match'}>{pending.length ? t('Review next document','审核下一份单据') : t('View comparison','查看匹配结果')} →</a>
        </div>}
        <Card className="sample-library">
          <div className="ds-row ds-row-between"><h2>{tab === 'review' ? t('Pending review','待处理') : t('Order PO-2084','采购单 PO-2084')}</h2>
            <span className="ds-muted">{t(`${3 - pending.length} of 3 approved`,`已批准 ${3 - pending.length} / 3`)}</span>
          </div>
          {list.map(({ sample, fixture, issues, approved, started }) => <a key={sample.id} href={sample.href} aria-label={zh ? '体验' + sample.zh : 'Try demo ' + sample.title.toLowerCase()}>
            <Icon name={sample.id} size="lg" />
            <span><strong>{t(sample.title, sample.zh)}</strong><small>{fixture.number}.pdf</small></span>
            <span>{approved ? t('Review complete','审核已完成') : !started ? t('Preview the original','查看原件') : issues ? t(sample.hint, sample.hintZh) : t('Ready for approval','可批准')}</span>
            <Badge tone={approved ? 'success' : started && issues ? 'warning' : 'info'}>{approved ? t('Approved','已批准') : !started ? t('New sample','未开始') : issues ? t(issues === 1 ? '1 issue' : issues + ' issues', issues + ' 项待核对') : t('Ready','已就绪')}</Badge>
            <Icon name="chevron-right" size="sm" />
          </a>)}
          {!list.length && <p>{t('All samples approved. Compare the three documents above.', '所有单据已批准。点击上方的三单匹配查看核对结果。')}</p>}
        </Card>
        <Button onClick={() => setConfirm(true)}>{t('Restart samples','重新练习')}</Button>
        <Dialog open={confirm} title={t('Restart all samples?','重新开始所有练习？')} onClose={() => setConfirm(false)}>
          <p>{t('This clears sample corrections and approvals in this tab.','这会清除本标签页内的示例更正和核准进度。')}</p>
          <Button variant="primary" onClick={() => { setConfirm(false); restart(); }}>{t('Reset samples','清除并重来')}</Button>
        </Dialog>
        {tab === 'workspace' && <a href="#/demo/split">{t('Try split deliveries and invoices','体验分批送货与开票')} →</a>}
      </>}
    </section>}
  </AppShell>;
}
