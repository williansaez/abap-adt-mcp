import { PAGE_HTML } from '../page';
import { MESSAGES } from '../i18n';

describe('console page', () => {
  it('loads nothing from outside the console', () => {
    const urls = PAGE_HTML.replace(/placeholder(="[^"]*"|: '[^']*')/g, '').match(/https?:\/\//g);
    expect(urls).toBeNull();
  });

  it('en and pt-BR have the same keys', () => {
    expect(Object.keys(MESSAGES['pt-BR']).sort()).toEqual(Object.keys(MESSAGES.en).sort());
    expect(Object.keys(MESSAGES.en).length).toBeGreaterThan(10);
  });

  it('no message uses an em dash', () => {
    for (const lang of Object.values(MESSAGES)) for (const v of Object.values(lang)) expect(v).not.toContain('—');
  });

  it('embeds the messages', () => {
    expect(PAGE_HTML).toContain(JSON.stringify(MESSAGES));
  });
});
