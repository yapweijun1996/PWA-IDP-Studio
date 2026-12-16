import { useLocale } from '../ds/locale';
import { Button, Icon, PageHeader } from '../ds';

export function StudioHeader({ title, description, onChoose }: { title: string; description: string; onChoose?: () => void }) {
  const { t } = useLocale();
  return <PageHeader title={title} description={description}
    breadcrumb={<><a href="#/">{t('Home', '首页')}</a> <Icon name="chevron-right" size="sm" /> {title}</>}
    actions={onChoose
      ? <Button variant="primary" onClick={onChoose}><Icon name="upload" size="sm" />{t('Upload documents', '上传单据')}</Button>
      : <a className="studio-upload-link" href="#/documents"><Icon name="upload" size="sm" />{t('Upload documents', '上传文件')}</a>} />;
}
