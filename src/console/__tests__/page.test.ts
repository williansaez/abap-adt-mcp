import { PAGE_HTML } from '../page';
import { MESSAGES } from '../i18n';
import { FIELDS } from '../schema';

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

  it('no message holds a dollar sign or a tag', () => {
    for (const lang of Object.values(MESSAGES)) for (const v of Object.values(lang)) expect(v).not.toMatch(/[$<]/);
  });

  it('has a label and a help text for every field, in both languages', () => {
    for (const [name, lang] of Object.entries(MESSAGES) as [string, Record<string, string>][]) {
      const missing: string[] = [];
      for (const f of FIELDS) {
        const id = f.key.replace(/\./g, '_');
        const need = [`f_${id}`];
        if (!f.secret && f.key !== 'authType') need.push(`h_${id}`);
        for (const o of f.options ?? []) need.push(`o_${id}_${o}`);
        if (f.key === 'authType') for (const o of f.options ?? []) need.push(`h_authType_${o}`);
        for (const k of need) if (!lang[k]) missing.push(k);
      }
      expect({ name, missing }).toEqual({ name, missing: [] });
    }
  });

  it('ships a script that parses', () => {
    const script = PAGE_HTML.slice(PAGE_HTML.lastIndexOf('<script>') + 8, PAGE_HTML.lastIndexOf('</script>'));
    expect(() => new Function(script)).not.toThrow();
  });

  it('writes data only as text and opens no native dialog', () => {
    expect(PAGE_HTML).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML|document\.write|[^.\w](alert|confirm|prompt)\(/);
  });

  it('is a desktop page: no phone layout, a dialog that keeps its title and buttons in place', () => {
    expect(PAGE_HTML).not.toContain('max-width:600px');
    expect(PAGE_HTML).not.toContain('name="viewport"');
    expect(PAGE_HTML).toContain('.fold>summary{position:relative;padding-right:28px}');
    expect(PAGE_HTML).toContain('.fold>summary .chev{position:absolute;right:0;top:12px}');
    expect(PAGE_HTML).toContain('.fbody{');
    expect(PAGE_HTML).toContain('class: \'fhead\'');
  });

  it('asks before a typed draft is dropped', () => {
    expect(PAGE_HTML).toContain('function closeForm(');
    expect(MESSAGES.en.discardAsk).toBe('Discard changes?');
  });

  it('treats list values that differ only in case as duplicates', () => {
    expect(PAGE_HTML).toContain('x.toLowerCase()');
  });
});
