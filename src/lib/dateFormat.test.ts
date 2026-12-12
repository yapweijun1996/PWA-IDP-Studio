import { describe, expect, it } from 'vitest';
import { dateHint } from './settings';

describe('dateHint', () => {
  it('adds nothing for automatic or unset, so existing behaviour is unchanged', () => {
    expect(dateHint({})).toBe('');
    expect(dateHint({ dateFormat: 'auto' })).toBe('');
  });
  it('tells the model which way round a numeric date reads, and still asks for ISO output', () => {
    expect(dateHint({ dateFormat: 'dmy' })).toMatch(/DAY first.*7 February 2026.*YYYY-MM-DD/s);
    expect(dateHint({ dateFormat: 'mdy' })).toMatch(/MONTH first.*July 2, 2026.*YYYY-MM-DD/s);
  });
});
