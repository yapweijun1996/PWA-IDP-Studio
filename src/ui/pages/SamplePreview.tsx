import { useEffect, useState } from 'react';
import { AppShell, Button, Icon, PageHeader, Spinner } from '../../ds';
import { useLocale } from '../../ds/locale';
import { renderFile } from '../../lib/pdf';
import { samples, type Sample } from '../demo/catalog';
import { fixtures } from '../demo/documents';
import { navItems } from '../nav';
import { DisplayControls } from '../DisplayControls';

export function SamplePreview({ selected, onStart }: { selected: Sample; onStart: () => void }) {
  const { t, zh } = useLocale();
  const { original, number } = fixtures[selected.id];
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    let active = true;
    renderFile(original, { maxPages: 1 }).then(([page]) => {
      if (active) setPreview('data:' + page.mimeType + ';base64,' + page.data);
    }).catch(() => { if (active) setPreview(''); });
    return () => { active = false; };
  }, [original]);

  return <AppShell brand="IDP Studio" right={<DisplayControls />} items={navItems('home', 0, zh)}>
    <section className="studio-page ds-sheet">
      <PageHeader title={t('Choose a sample PDF','选择示例 PDF')} description={t('Preview the original, then proceed to review the sample data. No API key needed.', '先预览原件，再开始核对示例数据。无需 API 密钥。')} />
      <div className="sample-preview">
        <div className="ds-sheet">
          <div className="intro-docs">{samples.map(sample => <a key={sample.id} href={sample.href} aria-current={sample === selected ? 'page' : undefined}
            aria-label={t('Try demo ' + sample.title.toLowerCase(), '体验' + sample.zh)}>
            <Icon name={sample.id} size="lg" /><span><strong>{t(sample.title, sample.zh)}</strong><small>{fixtures[sample.id].number}.pdf</small></span>
            {sample === selected && <Icon name="check" />}
          </a>)}</div>
          <Button variant="primary" onClick={onStart}>{t('Proceed','开始核对')} <Icon name="chevron-right" size="sm" /></Button>
          <a href="#/">{t('Back to Home','返回首页')}</a>
        </div>
        <figure aria-label={number + '.pdf'}>
          {preview === undefined ? <Spinner label={t('Opening PDF…','正在打开 PDF…')} /> : preview
            ? <img src={preview} alt={t('Original ', '原件 ') + number + '.pdf'} />
            : <p>{t('Preview unavailable. Select another sample or reload.', '无法预览，请选择其他示例或刷新页面。')}</p>}
        </figure>
      </div>
    </section>
  </AppShell>;
}
