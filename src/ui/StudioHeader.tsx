import { useLocale } from '../ds/locale';
import { Icon, PageHeader } from '../ds';

export function StudioHeader({ title, description }: { title: string; description: string }) {
  const { t } = useLocale();
  return <PageHeader title={title} description={description}
    breadcrumb={<><a href="#/">{t('Home', '首页')}</a> <Icon name="chevron-right" size="sm" /> {title}</>}
    actions={<a className="studio-upload-link" href="#/"><Icon name="upload" size="sm" />{t('Upload documents', '上传文件')}</a>} />;
}
