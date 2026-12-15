import { Icon, PageHeader } from '../../ds';
import { useLocale } from '../../ds/locale';

export function Tools() {
  const { t } = useLocale();
  const tools = [
    ['playground','code-file',t('Developer Playground','开发者试验台'),t('Test a file, adjust fields and inspect model calls.','测试文件、调整字段和检查模型调用。')],
    ['templates','database',t('Templates','提取模板'),t('Choose which fields to read from repeated layouts.','为常见版式指定提取字段。')],
    ['label-studio','tag',t('Label Studio','页面标注'),t('Group pages that belong to the same document.','把属于同一份文件的页面分组。')],
    ['validation','approval',t('Validation','数据校验'),t('Investigate failed checks before export.','查看导出前未通过的校验项。')],
    ['json-explorer','code-file',t('JSON Explorer','JSON 查看器'),t('Inspect structured data and original evidence.','查看结构化数据和原始依据。')],
    ['evaluation','audit-trail',t('Evaluation','提取评估'),t('Compare extraction results with a test set.','将提取结果和测试集进行比较。')],
    ['jobs','collection',t('Backend jobs','后台任务'),t('Check the queue, results and ERP drafts.','查看处理队列、识别结果与 ERP 草稿。')],
  ] as const;
  const groups = [
    { title: t('Prepare and check documents','准备和检查单据'), links: tools.slice(0, 4) },
    { title: t('Inspect results and integrations','分析结果与系统对接'), links: tools.slice(4) },
  ];
  return <section className="studio-page ds-sheet">
    <PageHeader title={t('More tools','更多工具')} description={t('Optional tools for recurring formats, troubleshooting and integration.','按需使用模板、排查问题或准备系统对接。')} />
    {groups.map(group => <section className="ds-sheet" key={group.title}>
      <h2>{group.title}</h2>
      <div className="tool-links">{group.links.map(([href, icon, title, text]) => <a key={href} href={'#/' + href}>
        <Icon name={icon} /><span><strong>{title}</strong><small>{text}</small></span><Icon name="chevron-right" size="sm" /></a>)}
      </div>
    </section>)}
  </section>;
}
