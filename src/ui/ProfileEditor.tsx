import invoiceExample from '../../examples/developer-invoice.json?raw';
import { useLocale } from '../ds/locale';
import { useState } from 'react';
import { Badge, Button, Card, Dialog, Field, Input, Notice, Select } from '../ds';
import { defaultSection } from '../lib/sections';
import { exportProfiles, loadMode, loadProfiles, parseProfileImport, saveMode, saveProfiles, validateProfile } from '../lib/profiles';
import type { ExtractionProfile, TemplateMatch } from '../lib/agent/contract';
import { DOCUMENT_TYPES, type DocumentType } from '../lib/types';
import { displayName } from './labels';
import { readable } from './nav';
import { ProfileFieldsForm } from './ProfileFieldsForm';
/** `advanced` shows the technical keys (hidden by default: users name fields in words and the key is derived). */
/** The suggestion settings with `patch` applied; an empty party and no type mean no settings at all (the key is dropped). */
function withMatch(profile: ExtractionProfile, patch: Partial<TemplateMatch>): ExtractionProfile {
  const next = { ...profile.match, ...patch };
  const match: TemplateMatch = { ...(next.party !== undefined && next.party !== '' ? { party: next.party } : {}), ...(next.documentType ? { documentType: next.documentType } : {}) };
  const { match: _dropped, ...rest } = profile;
  return Object.keys(match).length ? { ...rest, match } : rest;
}
export function ProfileEditor({ advanced = false }: { advanced?: boolean } = {}) {
  const { t, zh } = useLocale();
  const builtins: Record<string,string> = { 'doc-info': '单据资料', 'doc-info-rows': '单据资料与明细', invoice:'发票与合计' };
  const titleOf = (p: ExtractionProfile) => zh && p.builtin ? builtins[p.id] ?? p.name : p.name;
  const [profiles, setProfiles] = useState(loadProfiles);
  const [example] = useState(() => parseProfileImport(invoiceExample).profiles[0]);
  function useForUpload(profile: ExtractionProfile) {
    const next = { kind: 'targeted' as const, profileId: profile.id };
    saveMode(next);
    setMode(next);
    window.location.hash = '#/';
  }
  const [draft, setDraft] = useState<ExtractionProfile>();
  const [locked, setLocked] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<ExtractionProfile>();
  const [pending, setPending] = useState<ExtractionProfile[]>([]);
  const [mode, setMode] = useState(loadMode);
  const [imported, setImported] = useState<number>();
  const download = (items: ExtractionProfile[]) => {
    const url = URL.createObjectURL(new Blob([exportProfiles(items)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'idp-studio-profiles.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const importProfiles = (items: ExtractionProfile[]) => {
    const next = [...profiles];
    for (const profile of items) {
      const conflict = next.some(p => p.id === profile.id || p.name === profile.name);
      let name = profile.name;
      if (conflict) {
        name = `${profile.name} copy`;
        let n = 2;
        while (next.some(p => p.name === name)) name = `${profile.name} copy ${n++}`;
      }
      next.push({ ...profile, id: conflict ? crypto.randomUUID() : profile.id, name, builtin: false });
    }
    persist(next); setPending([]); setImported(items.length);
  };
  const fields = (profile: ExtractionProfile, section: 'fields' | 'rowFields', title: string) => <section aria-label={`${titleOf(profile)} ${title}`}><h4>{title}</h4>{profile[section].length ? <ul>{profile[section].map(f => <li key={f.key}>{zh && profile.builtin ? displayName(f.key, true) : f.label} {advanced && <>(<code>{f.key}</code>) </>}<Badge>{f.type}</Badge> {section === 'fields' && (f.section ?? defaultSection(f.key, f.type)) === 'footer' && <Badge tone="info">{t("Footer","页尾")}</Badge>} {f.required && <strong>{t("Required *","必填 *")}</strong>}</li>)}</ul> : <p className="ds-muted">{t("None","无")}</p>}</section>;
  const begin = (profile?: ExtractionProfile) => { setErrors([]); setLocked(new Set(profile ? [...profile.fields, ...profile.rowFields].map(f => f.key) : [])); setDraft(profile ? structuredClone(profile) : { id: crypto.randomUUID(), name: '', fields: [], rowFields: [] }); };
  const persist = (next: ExtractionProfile[]) => { saveProfiles(next); setProfiles(loadProfiles()); };
  return <Card><h2>{t("Extraction templates","模板库")}</h2><div className="ds-row"><Button onClick={() => begin()}>{t("Create template","创建模板")}</Button><Button disabled={!profiles.some(p => !p.builtin)} onClick={() => download(profiles.filter(p => !p.builtin))}>{t("Export all custom templates","导出全部自定义模板")}</Button></div>
    {example && !profiles.some(p => p.id === example.id || p.name === example.name) && <div className="template-example">
      <div><strong>{t('Developer invoice','开发者发票示例')}</strong>
        <p>{t('Try addresses, due date, item codes, tax and discounts. Edit the template whenever you need to.', '包含到期日、账单与送货地址、SKU、行税额和折扣。可随时调整字段。')}</p></div>
      <div className="ds-row">
        <Button onClick={() => { importProfiles([example]); useForUpload(example); }}>{t('Use invoice example','使用发票示例模板')}</Button>
        <Button variant="ghost" onClick={() => download([example])}>{t('Download example JSON','下载示例 JSON')}</Button>
      </div>
    </div>}
    <Field label={t("Import templates","导入模板")}><Input type="file" accept=".json,application/json" onChange={async e => {
      const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
      setImported(undefined); setPending([]);
      try {
        const result = parseProfileImport(await file.text()); setErrors(result.errors);
        if (result.errors.length) return;
        const seen = [...profiles];
        const conflict = result.profiles.some(p => { const found = seen.some(s => s.id === p.id || s.name === p.name); seen.push(p); return found; });
        if (conflict) setPending(result.profiles); else importProfiles(result.profiles);
      } catch { setErrors(['Could not read the template file.']); }
    }} /></Field>
    {imported !== undefined && <Notice>{imported === 0 ? 'The file contains no templates.' : `Imported ${imported} template${imported === 1 ? '' : 's'}.`}</Notice>}
    {!profiles.some(p => !p.builtin) && <p className="ds-muted">{t("No custom templates yet. Create a template, duplicate a built-in, or import a template file.","暂无自定义模板。可新建、复制内置模板或导入文件。")}</p>}
    {!draft && errors.length > 0 && <Notice tone="error"><ul>{errors.map((error, i) => <li key={i}>{error}</li>)}</ul></Notice>}
    {profiles.map(profile => <Card key={profile.id}><h3>{titleOf(profile)}</h3><Badge>{profile.builtin ? t('Built-in · locked','内置 · 只读') : t('Custom template','自定义模板')}</Badge><p>{mode.kind === 'targeted' && mode.profileId === profile.id ? t('Used by Targeted mode for the next upload','下次上传将按此模板提取') : t('Not selected for the next upload','下次上传未选用')}</p>{profile.match && <p>{t("Suggested for","建议用于")} {[profile.match.party && `documents from ${profile.match.party}`, profile.match.documentType && readable(profile.match.documentType).toLowerCase()].filter(Boolean).join(', ')}.</p>}{fields(profile, 'fields', t('Header fields','单据字段'))}{fields(profile, 'rowFields', t('Row columns','明细列'))}<div className="ds-row"><Button onClick={() => useForUpload(profile)}>{t("Use","下次上传使用")} {titleOf(profile)} {t("for next upload","模板")}</Button><Button onClick={() => download([profile])}>{t("Export","导出")} {titleOf(profile)}</Button><Button onClick={() => begin({ ...profile, id: crypto.randomUUID(), name: `${titleOf(profile)} copy`, builtin: false })}>{t("Duplicate","复制")} {titleOf(profile)}</Button>{!profile.builtin && <><Button onClick={() => begin(profile)}>{t("Edit","编辑")} {titleOf(profile)}</Button><Button variant="danger" onClick={() => setDeleting(profile)}>{t("Delete","删除")} {titleOf(profile)}</Button></>}</div></Card>)}
    <Dialog open={!!deleting} onClose={() => setDeleting(undefined)} title={t("Delete extraction template?","删除提取模板？")}><p>{t("Delete","删除")} {deleting?.name}{t("? Existing batch snapshots are retained.","？已保存的批次快照将保留。")}</p><Button onClick={() => setDeleting(undefined)}>{t("Cancel","取消")}</Button><Button variant="danger" onClick={() => { if (!deleting) return; persist(profiles.filter(p => p.id !== deleting.id)); if (mode.kind === 'targeted' && mode.profileId === deleting.id) { saveMode({ kind: 'auto' }); setMode({ kind: 'auto' }); } setDeleting(undefined); }}>{t("Delete template","删除模板")}</Button></Dialog>
    <Dialog open={pending.length > 0} onClose={() => setPending([])} title={t("Import template conflicts","导入的模板有冲突")}><p>{t("Matching IDs or names will be renamed as copies. Existing templates will not be overwritten.","编号或名称重复的模板将另存为副本，已有模板保持不变。")}</p><ul>{pending.map((p, i) => <li key={i}>{p.name}</li>)}</ul><Button onClick={() => setPending([])}>{t("Cancel","取消")}</Button><Button onClick={() => importProfiles(pending)}>{t("Import as copies","导入为副本")}</Button></Dialog>
    <Dialog open={!!draft} onClose={() => setDraft(undefined)} title={t("Edit extraction template","编辑提取模板")}>{draft && <><Field label={t("Template name","模板名称")}><Input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></Field><Field label={t("Suggest for supplier or customer (optional)","匹配供应商或客户（可选）")}><Input value={draft.match?.party ?? ''} placeholder={t("For example ABC Trading","例如 ABC Trading")} onChange={e => setDraft(withMatch(draft, { party: e.target.value }))} /></Field><Field label={t("Suggest for document type (optional)","匹配单据类型（可选）")}><Select value={draft.match?.documentType ?? ''} onChange={e => setDraft(withMatch(draft, { documentType: (e.target.value || undefined) as DocumentType | undefined }))}><option value="">{t("Any","不限")}</option>{DOCUMENT_TYPES.filter(type => type !== 'unknown').map(type => <option key={type} value={type}>{readable(type)}</option>)}</Select></Field><p className="ds-muted">{t("When a new document is from this supplier or customer, or is of this type, this template is suggested after the document is read. It is never used without asking.","识别出的客户、供应商或单据类型符合条件时，系统会推荐此模板。经你确认后才会使用。")}</p><ProfileFieldsForm draft={draft} onChange={setDraft} locked={locked} advanced={advanced} />{errors.length > 0 && <Notice tone="error"><ul>{errors.map((error, i) => <li key={i}>{error}</li>)}</ul></Notice>}<Button onClick={() => setDraft(undefined)}>{t("Cancel","取消")}</Button><Button variant="primary" onClick={() => { const problems = validateProfile(draft); setErrors(problems); if (!problems.length) { persist([...profiles.filter(p => p.id !== draft.id), draft]); setDraft(undefined); } }}>{t("Save template","保存模板")}</Button></>}</Dialog></Card>;
}
