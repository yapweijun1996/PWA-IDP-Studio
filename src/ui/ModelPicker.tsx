import { useEffect, useEffectEvent, useState } from 'react';
import { Button, Field, Input, Select } from '../ds';
import { useLocale } from '../ds/locale';
import { listModels, sampleCost, type ModelOption } from '../lib/modelCatalog';
import { contextFor, extractionLimits } from '../lib/providers';
import { DEFAULT_MODELS, type Settings } from '../lib/settings';

type Update = (patch: Partial<Settings>) => void;
type Status = 'idle' | 'loading' | 'ready' | 'failed' | 'unauthorized';

function choose(s: Settings, id: string, automatic: boolean, option?: ModelOption) {
  return {
    models: { ...s.models, [s.provider]: id },
    modelInfo: { ...s.modelInfo, [s.provider]: { id, automatic, context: option?.context, maximum: option?.maximum, output: option?.output } },
  };
}

export function useModelList(s: Settings, update: Update) {
  const [items, setItems] = useState<ModelOption[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [version, refresh] = useState(0);
  const provider = s.provider;
  const key = s.keys[provider]?.trim() ?? '';
  const port = s.lmPort;
  const canLoad = provider !== 'custom' && (provider === 'lmstudio' || !!key);
  const apply = useEffectEvent((options: ModelOption[]) => {
    const current = s.models[provider]?.trim();
    const automatic = !current || !!s.modelInfo?.[provider]?.automatic;
    const pick = automatic ? options.find(item => item.eligible) : options.find(item => item.id === current);
    if (pick) update(choose(s, pick.id, automatic, pick));
    else if (automatic && current) update(choose(s, '', true));
    setItems(options);
    setStatus('ready');
  });
  useEffect(() => {
    setItems([]);
    // A saved cloud credential stays idle until edited or explicitly refreshed.
    if (!canLoad || (!version && provider !== 'lmstudio')) { setStatus('idle'); return; }
    setStatus('loading');
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
        const options = await listModels(provider, key, port, signal);
        if (!controller.signal.aborted) apply(options);
      } catch (error) {
        if (!controller.signal.aborted) setStatus(error instanceof Error && /^(401|403)$/.test(error.message) ? 'unauthorized' : 'failed');
      }
    }, 500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [provider, key, port, version, canLoad]);
  const needsSelection = status === 'ready' && !s.models[provider]?.trim();
  return {items, status, canLoad, needsSelection, refresh: () => refresh(v => v+1), reset: () => refresh(0)};
}

export function ModelPicker({ s, update, list }: { s: Settings; update: Update; list: ReturnType<typeof useModelList> }) {
  const { t } = useLocale();
  const { items, status, canLoad, refresh } = list;
  const local = s.provider === 'lmstudio';
  const id = s.models[s.provider] ?? '';
  const selected = items.find(item => item.id === id.trim());
  const [manual, setManual] = useState(false);
  const info = s.modelInfo?.[s.provider];
  const best = items.find(item => item.eligible);
  const effective = contextFor(s);
  const limits = extractionLimits(s);
  const price = selected && sampleCost(selected);
  const hint = status === 'loading' ? t('Finding models…','正在获取模型…')
    : status === 'unauthorized' ? t('Check the key or model list permissions.','请检查密钥或模型列表权限。')
    : status === 'failed' ? local ? t('Start the LM Studio server and check its port and browser access (CORS).','请启动 LM Studio 服务，检查端口及浏览器跨域权限（CORS）。')
      : t('Model list unavailable. Retry or enter a model ID.','无法获取模型列表，请重试或输入模型 ID。')
    : status === 'ready' && !items.length ? t('No compatible models found. Check image and tool support.','未找到兼容模型，请确认支持图片和工具调用。')
    : status === 'ready' && !best ? t('No verified automatic choice. Select a model manually.','暂无可自动选择的模型，请手动选择。')
    : selected && info?.automatic ? local ? t('Vision model selected automatically.','已自动选择视觉模型。')
      : t('Lowest estimate among priced vision models.','已选有报价的视觉模型中预估费用最低的一款。') : '';
  const select = (value: string) => {
    if (!value) { setManual(true); return; }
    setManual(false);
    const auto = value === '__auto__';
    const pick = auto ? best : items.find(item => item.id === value);
    if (pick) update(choose(s, pick.id, auto, pick));
  };
  return <>
    {!!items.length && <Field label={t('Available models','可用模型')}>
      <Select value={manual ? '' : selected?.id ?? ''} onChange={e => select(e.target.value)}>
        {best && <option value="__auto__">{local ? t('Auto select','自动选择') : t('Auto · lowest estimated cost','自动 · 最低预估费用')}</option>}
        {items.map(item => <option key={item.id} value={item.id}>{item.id}{item.loaded ? t(' · loaded',' · 已加载') : ''}</option>)}
        <option value="">{t('Enter model ID…','手动输入模型 ID…')}</option>
      </Select>
    </Field>}
    {(!selected || manual) && <Field label={t('Model','模型')}><Input value={id} placeholder={DEFAULT_MODELS[s.provider]}
      onChange={e => { setManual(true); update(choose(s, e.target.value, false, items.find(item => item.id === e.target.value))); }} /></Field>}
    {canLoad && <div className="ds-row">
      <span role="status">{hint}</span>
      <Button disabled={status === 'loading'} onClick={refresh}>{t('Refresh models','刷新模型')}</Button>
    </div>}
    {price != null && <p className="ds-muted">{t('Estimated USD for 4,000 input + 1,000 output tokens', '按输入 4,000、输出 1,000 个 token 估算（美元）')} · ${price.toFixed(6)}</p>}
    {info?.context && <p className="ds-muted">{local ? t('Loaded context','已加载上下文') : t('Context','上下文')} · {info.context.toLocaleString()} tokens</p>}
    {local && selected?.maximum && <p className="ds-muted">{t('Model maximum','模型上限')} · {selected.maximum.toLocaleString()} tokens</p>}
    {local && <Field label={t('Context budget (tokens)','上下文预算（token）')} hint={t('Limits pages and output per request. Set the actual context in LM Studio and refresh.','限制每次请求的页数和输出长度。实际上下文长度请在 LM Studio 设置后刷新。')}>
      <Input type="number" min={1} placeholder={String(info?.context ?? 8192)} value={s.lmContext ?? ''}
        onChange={e => update({ lmContext: Number(e.target.value) || undefined })} /></Field>}
    <p className="ds-muted">{t('Effective budget','实际预算')} · {effective.toLocaleString()} tokens · {t(
      `Auto paging · up to ${limits.window} pages for grouping and ${limits.extractPages} for extraction per request`,
      `自动分页 · 每次分组最多 ${limits.window} 页，提取最多 ${limits.extractPages} 页`)}</p>
  </>;
}
