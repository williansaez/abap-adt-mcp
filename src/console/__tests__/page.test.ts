import { PAGE_HTML } from '../page';
import { MESSAGES } from '../i18n';
import { FIELDS } from '../schema';
import { settableToolsets } from '../../lib/settings';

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

  it('opens no group on create just for being the policy; only a group with a required field', () => {
    expect(PAGE_HTML).not.toContain('{ policy: true }');
    expect(PAGE_HTML).toContain('editing.create && fields.some(isRequired)');
  });

  it('marks every required field with a hidden asterisk, from one rule that validation shares', () => {
    expect(PAGE_HTML).toContain("class: 'req', 'aria-hidden': 'true'");
    expect(PAGE_HTML).toContain("'aria-required': isRequired(f)");
    expect(PAGE_HTML).toContain('if (isRequired(f)) bad(');
    expect(PAGE_HTML).toContain('.req{margin-left:3px;color:var(--fail)}');
  });

  it('explains the asterisk in both languages', () => {
    expect(MESSAGES.en.requiredLegend).toBe('* required');
    expect(MESSAGES['pt-BR'].requiredLegend).toBe('* obrigatório');
  });

  it('has the trace switch in both languages, never asks for an environment variable, and uses the switch markup', () => {
    for (const [name, lang] of Object.entries(MESSAGES) as [string, Record<string, string>][]) {
      for (const k of ['traceSwitch', 'traceHelp', 'traceFixed', 'traceLocked', 'logsOffTraceTitle', 'logsOffTrace']) {
        expect({ name, k, ok: !!lang[k] }).toEqual({ name, k, ok: true });
        expect(lang[k]).not.toMatch(/MCP_|variable|variável|ambiente|environment/i);
      }
    }
    expect(MESSAGES.en.traceSwitch).toBe('Record requests to SAP');
    expect(MESSAGES['pt-BR'].traceSwitch).toBe('Gravar requisições ao SAP');
    expect(MESSAGES.en.traceFixed).toBe('Turned on by the server configuration');
    expect(MESSAGES['pt-BR'].traceFixed).toBe('Ligado pela configuração do servidor');
    expect(MESSAGES.en.traceHelp).toContain('10 MB');
    expect(MESSAGES['pt-BR'].traceHelp).toContain('10 MB');
    expect(PAGE_HTML).toContain("class: 'sw', for: 'tr-sw'");
    expect(PAGE_HTML).toContain("role: 'switch'");
    expect(PAGE_HTML).toContain("'/api/trace'");
  });

  describe('settings screen', () => {
    const langs = Object.entries(MESSAGES) as [string, Record<string, string>][];
    const KEYS = ['navSettings', 'settingsTitle', 'settingsSub', 'settingsSave', 'settingsSaved', 'settingsLocked', 'settingsFixed', 'settingsNow', 'settingsDiscardNote', 'sSafety', 'sDiag', 'sTools', 'sAdv',
      ...['readOnly', 'audit', 'requestTimeoutSeconds', 'exportRoot', 'browserPath'].flatMap((k) => [`st_${k}`, `sh_${k}`]),
      ...settableToolsets().flatMap((n) => [`ts_${n}`, `tsd_${n}`])];

    it('has a button left of the language select, with a gear and the text, and a route', () => {
      const bar = PAGE_HTML.slice(PAGE_HTML.indexOf('<header class="bar">'), PAGE_HTML.indexOf('</header>'));
      expect(bar.indexOf('id="settings"')).toBeGreaterThan(bar.indexOf('</nav>'));
      expect(bar.indexOf('id="settings"')).toBeLessThan(bar.indexOf('id="lang"'));
      expect(bar).toContain('href="#/settings"');
      expect(bar).toContain('<use href="#i-gear"/>');
      expect(bar).toContain('<span>Settings</span>');
      expect(PAGE_HTML).toContain('<symbol id="i-gear"');
      expect(PAGE_HTML).toContain("if (parts[0] === 'settings') return { name: 'settings' };");
      expect(PAGE_HTML).toContain("gear.setAttribute('aria-current', 'page')");
    });

    it('says everything in both languages', () => {
      for (const [name, lang] of langs) {
        const missing = KEYS.filter((k) => !lang[k]);
        expect({ name, missing }).toEqual({ name, missing: [] });
      }
      expect(MESSAGES.en.navSettings).toBe('Settings');
      expect(MESSAGES['pt-BR'].navSettings).toBe('Configurações');
      expect(MESSAGES['pt-BR'].settingsSaved).toBe('Salvo. Vale na próxima vez que o servidor iniciar: feche e abra de novo o seu assistente.');
      expect(MESSAGES.en.settingsFixed).toBe('Fixed by the server configuration');
      expect(MESSAGES['pt-BR'].settingsFixed).toBe('Fixado pela configuração do servidor');
      expect(MESSAGES['pt-BR'].st_readOnly).toBe('Somente leitura em todos os sistemas');
      expect(MESSAGES['pt-BR'].st_audit).toBe('Registrar o que o agente faz (auditoria)');
    });

    it('never names an environment variable in what it shows', () => {
      for (const [name, lang] of langs) {
        for (const [k, v] of Object.entries(lang)) {
          if (!/^(settings|sSafety|sDiag|sTools|sAdv|st_|sh_|ts_|tsd_|navSettings)/.test(k)) continue;
          expect({ name, k, v: /MCP_|SAP_[A-Z]|environment|variável de ambiente|ambiente/i.test(v) ? v : null }).toEqual({ name, k, v: null });
        }
      }
    });

    it('reuses the trace switch and the discard strip, with no second copy', () => {
      expect(PAGE_HTML.match(/'\/api\/trace'/g)).toHaveLength(1);
      expect(PAGE_HTML.match(/id: 'tr-sw'/g)).toHaveLength(1);
      expect(PAGE_HTML).toContain('stSection(\'sDiag\', \'sDiagText\', traceSwitch()');
      expect(PAGE_HTML).toContain("t('keepEditing')");
      expect(PAGE_HTML).toContain("t('discard')");
      expect(PAGE_HTML).toContain("'/api/settings'");
    });
  });
});
