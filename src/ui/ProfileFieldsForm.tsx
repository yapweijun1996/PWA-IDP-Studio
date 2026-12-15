import { useLocale } from '../ds/locale';
import { Button, Card, Checkbox, Field, Input, Select } from '../ds';
import { keyFromLabel } from '../lib/profiles';
import { defaultSection, SECTION_LABELS, type Section } from '../lib/sections';
import type { ExtractionProfile, FieldType, ProfileField } from '../lib/agent/contract';

/**
 * The fields-and-columns form shared by the Templates page and "Customize fields" in review. Fields and columns are named in
 * plain words; the technical key follows the label until someone types one by hand (`advanced`). Keys in `locked` belong to
 * fields that were already saved and never change, because stored data and batch snapshots refer to them.
 */
export function ProfileFieldsForm({ draft, onChange, locked, advanced = false }: { draft: ExtractionProfile; onChange: (next: ExtractionProfile) => void; locked: ReadonlySet<string>; advanced?: boolean }) {
  const { t } = useLocale();
  const rows = (section: 'fields' | 'rowFields', title: string) => {
    const update = (index: number, patch: Partial<ProfileField>) => onChange({ ...draft, [section]: draft[section].map((f, i) => i === index ? { ...f, ...patch } : f) });
    const move = (index: number, offset: number) => { const next = [...draft[section]]; [next[index], next[index + offset]] = [next[index + offset], next[index]]; onChange({ ...draft, [section]: next }); };
    const others = (field: ProfileField) => [...draft.fields, ...draft.rowFields].filter(f => f !== field).map(f => f.key);
    const rename = (index: number, label: string) => {
      const field = draft[section][index]; const taken = others(field);
      const follows = !locked.has(field.key) && (field.key === '' || field.key === keyFromLabel(field.label, taken));
      update(index, follows ? { label, key: keyFromLabel(label, taken) } : { label });
    };
    return <section aria-label={title}><h3>{title}</h3>{draft[section].map((field, i) => <Card key={i}><Field label={`${title} ${i + 1} ${t('label','名称')}`}><Input value={field.label} onChange={e => rename(i, e.target.value)} /></Field>{advanced && <Field label={`${title} ${i + 1} ${t('key','字段名')}`}><Input value={field.key} onChange={e => update(i, { key: e.target.value })} /></Field>}<Field label={`${title} ${i + 1} ${t('type','类型')}`}><Select value={field.type} onChange={e => update(i, { type: e.target.value as FieldType })}>{['text', 'date', 'amount', 'quantity', 'integer', 'code'].map(type => <option key={type}>{type}</option>)}</Select></Field>{section === 'fields' && <Field label={`${title} ${i + 1} ${t('section','区域')}`}><Select value={field.section ?? defaultSection(field.key, field.type)} onChange={e => update(i, { section: e.target.value as Section })}>{(['info', 'footer'] as const).map(value => <option key={value} value={value}>{SECTION_LABELS[value]}</option>)}</Select></Field>}<Checkbox label={t("Required","必填")} checked={!!field.required} onChange={e => update(i, { required: e.target.checked })} /><div className="ds-row"><Button disabled={i === 0} onClick={() => move(i, -1)}>{t("Move up","上移")}</Button><Button disabled={i === draft[section].length - 1} onClick={() => move(i, 1)}>{t("Move down","下移")}</Button><Button onClick={() => onChange({ ...draft, [section]: draft[section].filter((_, index) => index !== i) })}>{t("Remove field","移除字段")}</Button></div></Card>)}<Button onClick={() => onChange({ ...draft, [section]: [...draft[section], { key: '', label: '', type: 'text' }] })}>{t("Add","添加")} {section === 'fields' ? t('field','字段') : t('column','明细列')}</Button></section>;
  };
  return <><p className="ds-muted">{t("Name each field in plain words, for example Batch No. Its technical key is created for you. A field is a value printed once on the document, either in the document info at the top or in the footer totals at the bottom (Section); a column is a value every row has.","使用容易理解的字段名，例如批次号。系统会自动生成技术字段名。单据资料和页尾合计通常只出现一次，明细列则对应每行的内容。")}</p>{rows('fields', t('Header fields','单据字段'))}{rows('rowFields', t('Row columns','明细列'))}<Checkbox label={t("Each row is a transaction","每行作为一笔交易")} checked={!!draft.rowsAsTransactions} onChange={e => onChange({ ...draft, rowsAsTransactions: e.target.checked })} /></>;
}
