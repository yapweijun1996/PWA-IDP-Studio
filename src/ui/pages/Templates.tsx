import { useLocale } from '../../ds/locale';
import { useState } from 'react';
import type { Batch } from '../../contract/types';
import type { Settings } from '../../lib/settings';
import { Card, Disclosure, Checkbox, DataTable, PageHeader } from '../../ds';
import { ProfileEditor } from '../ProfileEditor';
import { displayName } from '../labels';
import { AUTO_HEADER_KEYS, AUTO_ROW_KEYS, REQUIRED_FIELDS, TOTAL_KEYS } from '../../lib/standards';

export interface StudioPageProps { docs: Batch[]; settings: Settings; loading?: boolean; refresh: () => Promise<void> }

export function Templates(_props: StudioPageProps) {
  const { t, zh } = useLocale();
  const words = (keys: readonly string[]) => keys.map(k => displayName(k, zh)).join(zh ? '、' : ', ');
  const [advanced, setAdvanced] = useState(false);
  const info = AUTO_HEADER_KEYS.filter(key => !TOTAL_KEYS.includes(key));
  return <section className="studio-page ds-sheet"><PageHeader actions={<a href="#/playground">{t('Developer Playground','开发者试验台')} →</a>} title={t("Templates","提取模板")} breadcrumb={<><a href="#/tools"> {t("More tools","更多工具")}</a> {t("/ Templates","/ 提取模板")}</>} description={t("Save a template to request the same extra fields each time. You do not need one for automatic detection.","默认会自动识别单据字段。如果经常处理同一类单据，可以用模板指定每次要提取的内容。")} />
    <Checkbox label={t("Show technical keys","显示技术字段名")} checked={advanced} onChange={event => setAdvanced(event.target.checked)} />
    <ProfileEditor advanced={advanced} />
    <Card><Disclosure label={t("Standard fields by document type","各类单据的标准字段")}>
      <p>{t("Without a template, AI looks for these fields and returns only the ones printed on the document.","未选择模板时，系统会查找以下字段，仅返回单据中实际出现的内容。")}</p>
      <h3>{t("Document info","单据资料")}</h3><p>{words(info)}</p>
      <h3>{t("Row columns","明细列")}</h3><p>{words(AUTO_ROW_KEYS)}</p>
      <h3>{t("Totals","合计")}</h3><p>{words(TOTAL_KEYS)}</p>
      <DataTable caption={t("Required standard fields","必填标准字段")} rows={Object.entries(REQUIRED_FIELDS)} rowKey={row => row[0]} columns={[{ key: 'type', label: t('Document type','单据类型'), render: row => zh ? displayName(row[0], true) : row[0].replaceAll('_', ' ') }, { key: 'fields', label: t('Required fields','必填字段'), render: row => (advanced ? row[1].join(', ') : words(row[1])) || t('None','无') }]} />
      {advanced && <><h3>{t("Auto-mode header keys","自动识别的单据字段名")}</h3><ul>{AUTO_HEADER_KEYS.map(key => <li key={key}><code>{key}</code></li>)}</ul><h3>{t("Auto-mode row keys","自动识别的明细字段名")}</h3><ul>{AUTO_ROW_KEYS.map(key => <li key={key}><code>{key}</code></li>)}</ul></>}
    </Disclosure></Card></section>;
}
