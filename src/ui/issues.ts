import type { Issue } from '../contract/types';
import { readable } from './nav';
import { ruleCatalogEntry } from '../contract/ruleCatalog';
export const issueTitle = (code: string) => ruleCatalogEntry(code)?.title ?? readable(code);

/** Keep queue order and keyboard navigation in sync. Preserve document order within a severity. */
export function openReviewIssues(issues: readonly Issue[]) {
  const priority = { blocking: 0, error: 1, warning: 2, info: 3 };
  return issues.filter(issue => issue.status === 'open').sort((a, b) => priority[a.severity] - priority[b.severity]);
}
