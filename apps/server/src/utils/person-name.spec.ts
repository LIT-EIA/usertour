import { formatFullName, namePersonalisation, normalizeNamePart } from './person-name';

describe('formatFullName', () => {
  it('joins the parts and skips empty ones', () => {
    expect(formatFullName({ firstName: 'Ann', lastName: 'Smith' })).toBe('Ann Smith');
    expect(formatFullName({ firstName: 'Cher', lastName: null })).toBe('Cher');
    expect(formatFullName({ firstName: null, lastName: '' })).toBe('');
  });
});

describe('normalizeNamePart', () => {
  it('trims and turns blank values into null', () => {
    expect(normalizeNamePart('  Ann ')).toBe('Ann');
    expect(normalizeNamePart('   ')).toBeNull();
    expect(normalizeNamePart(undefined)).toBeNull();
  });
});

describe('namePersonalisation', () => {
  it('returns only the first name (never the last name), never null', () => {
    expect(namePersonalisation({ firstName: 'Ann', lastName: 'Lee' })).toEqual({
      firstName: 'Ann',
    });
    expect(namePersonalisation({ firstName: null, lastName: 'Lee' })).toEqual({ firstName: '' });
  });
});
