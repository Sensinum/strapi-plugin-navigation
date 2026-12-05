import ar from '../src/translations/ar';
import ca from '../src/translations/ca';
import de from '../src/translations/de';
import en from '../src/translations/en';
import es from '../src/translations/es';
import fr from '../src/translations/fr';
import tr from '../src/translations/tr';

const locales = { ar, ca, de, en, es, fr, tr };

const requiredKeys: Array<[string, string[]]> = [
  ['pages.settings.form.strictMode.label', ['pages', 'settings', 'form', 'strictMode', 'label']],
  ['pages.settings.form.strictMode.hint', ['pages', 'settings', 'form', 'strictMode', 'hint']],
  ['notification.navigation.pathConflicts', ['notification', 'navigation', 'pathConflicts']],
];

const valueAt = (source: unknown, path: string[]): unknown =>
  path.reduce<unknown>(
    (current, key) =>
      current && typeof current === 'object'
        ? (current as Record<string, unknown>)[key]
        : undefined,
    source
  );

describe('translations', () => {
  it.each(Object.entries(locales))('%s has every strict mode string', (_, locale) => {
    for (const [, path] of requiredKeys) {
      const value = valueAt(locale, path);

      expect(typeof value).toBe('string');
      expect((value as string).length).toBeGreaterThan(0);
    }
  });

  it.each(Object.entries(locales))(
    '%s keeps the {paths} placeholder in the conflict message',
    (_, locale) => {
      expect(valueAt(locale, ['notification', 'navigation', 'pathConflicts'])).toContain('{paths}');
    }
  );
});
