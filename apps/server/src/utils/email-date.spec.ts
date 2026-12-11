import { formatEmailDates } from './email-date';

describe('formatEmailDates', () => {
  it('formats the date in French and English', () => {
    expect(formatEmailDates(new Date('2026-12-07T18:00:00Z'))).toEqual({
      dateFR: '7 décembre 2026',
      dateEN: 'December 7, 2026',
    });
  });

  it('uses the Eastern date, not the UTC date (EST, winter)', () => {
    // 9:30 PM EST on Dec 7 is already Dec 8 in UTC.
    expect(formatEmailDates(new Date('2026-12-08T02:30:00Z'))).toEqual({
      dateFR: '7 décembre 2026',
      dateEN: 'December 7, 2026',
    });
  });

  it('follows daylight saving time (EDT, summer)', () => {
    // 11:30 PM EDT on July 1 (UTC-4) is July 2 in UTC.
    expect(formatEmailDates(new Date('2026-07-02T03:30:00Z'))).toEqual({
      dateFR: '1 juillet 2026',
      dateEN: 'July 1, 2026',
    });
  });
});
