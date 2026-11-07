import Gio from 'gi://Gio';
import { categorizeKey, compareKeys, formatTxtSection, groupKeys, isKeyExcludedFromProfile, isSchemaExcludedFromProfile, orderKeys } from '../bar-enhanced@mrvanguardia/profile-organizer.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

const sorted = ['light-bgcolor', 'candy10', 'bgcolor', 'candy2', 'dark-bgcolor'].sort(compareKeys);
assert(sorted.join() === 'bgcolor,dark-bgcolor,light-bgcolor,candy2,candy10',
    `variants must stay next to their base key in natural order, got ${sorted}`);

assert(categorizeKey('dark-bgcolor') === 'Top Bar: Colors', 'dark variants share the base key category');
assert(categorizeKey('bgcolor-wmax') === 'Maximized Window', 'wmax keys must not fall into bar colors');
assert(categorizeKey('hydro-clock-x') === 'Hydro Widgets', 'hydro keys are grouped');
assert(categorizeKey('trilands-join') === 'Top Bar: Layout', 'trilands-join sits next to bartype in the layout section');
assert(categorizeKey('totally-new-key') === 'Other', 'unknown keys fall back to Other');

const keys = ['bgcolor', 'hydro-clock-x', 'candy1', 'totally-new-key', 'bartype'];
const ordered = orderKeys(keys);
assert(ordered.length === keys.length && keys.every(k => ordered.includes(k)), 'no key may be lost or duplicated');
assert(groupKeys(keys, { categorize: false }).length === 1, 'uncategorized sections form one group');

const txt = formatTxtSection('org.example', ['bgcolor', 'bartype'], k => `'${k}'`, { categorize: true });
assert(txt === "[org.example]\n\n# --- Top Bar: Layout ---\nbartype='bartype'\n\n# --- Top Bar: Colors ---\nbgcolor='bgcolor'",
    `unexpected TXT layout:\n${txt}`);

// Every real schema key must be categorized (no silent drift into "Other").
const schemaFile = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent()
    .resolve_relative_path('bar-enhanced@mrvanguardia/schemas/org.gnome.shell.extensions.bar-enhanced.gschema.xml');
const schema = new TextDecoder().decode(schemaFile.load_contents(null)[1]);
const mainSchema = schema.slice(0, schema.indexOf('</schema>'));
const schemaKeys = [...mainSchema.matchAll(/<key [^>]*name="([^"]+)"/g)].map(m => m[1]);
const uncategorized = schemaKeys.filter(k => categorizeKey(k) === 'Other');
assert(uncategorized.length === 0, `schema keys without a profile category: ${uncategorized.join(', ')}`);

// Personal and internal data never travels in a profile.
const MAIN = 'org.gnome.shell.extensions.bar-enhanced';
for (const key of ['pause-reload', 'import-export', 'reloadstyle', 'removestyle', 'trigger-reload',
    'trigger-autotheme', 'count1', 'count12', 'prominent1', 'prominent6', 'monitor-width', 'monitor-height',
    'default-font', 'pywal-backup', 'yaru-gtk-backup', 'yaru-icon-backup'])
    assert(isKeyExcludedFromProfile(MAIN, key), `${key} must not be exported`);
// The features themselves stay in the theme; only their machine-local backups are dropped.
for (const key of ['pywal-sync', 'set-yarutheme', 'trilands-join'])
    assert(!isKeyExcludedFromProfile(MAIN, key), `${key} is a theme setting and must be exported`);
assert(isKeyExcludedFromProfile('org.gnome.shell.extensions.dynamic-music-pill', 'playback-history'), 'playback history is personal');
assert(isKeyExcludedFromProfile('org.gnome.shell.extensions.dynamic-music-pill', 'has-seen-first-hint'), 'first-hint flag is personal');
assert(isKeyExcludedFromProfile('org.gnome.shell.extensions.bar-enhanced.gdm.main', 'donation-dialog-shown'), 'donation flag is personal');
assert(isSchemaExcludedFromProfile('org.gnome.shell.extensions.bar-enhanced.gdm.window-state'), 'GDM window state is personal');
for (const key of ['bguri', 'dark-bguri', 'light-bguri', 'bgcolor', 'palette1', 'hydro-media-x'])
    assert(!isKeyExcludedFromProfile(MAIN, key), `${key} is part of the theme and must be exported`);
assert(!isKeyExcludedFromProfile('org.gnome.shell.extensions.bar-enhanced.gdm.appearance', 'background-image'), 'GDM background stays in the theme');
assert(!isKeyExcludedFromProfile('org.gnome.shell.extensions.vitals', 'monitor-width'), 'exclusions are per schema');

print('profile-organizer tests passed');
