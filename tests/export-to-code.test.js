// "Export to Code" must apply the same profile exclusions as the TXT/JSON export.
// Run with GSETTINGS_BACKEND=memory and GSETTINGS_SCHEMA_DIR pointing at the
// compiled extension schemas (see tests/validate-extension.sh).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { buildCodeProfile, compareKeys, isKeyExcludedFromProfile } from '../bar-enhanced@mrvanguardia/profile-organizer.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

const MAIN = 'org.gnome.shell.extensions.bar-enhanced';
const settings = new Gio.Settings({ schema_id: MAIN });

// Same selection as BarEnhancedPrefs._getProfileKeys().
const keys = settings.list_keys()
    .filter(key => !isKeyExcludedFromProfile(MAIN, key))
    .sort(compareKeys);
const data = buildCodeProfile(keys, key => settings.get_value(key).deep_unpack());
const exported = [...Object.keys(data.main), ...Object.keys(data.enhanced)];

const forbidden = /^(pause-reload|import-export|reloadstyle|removestyle|default-font|pywal-backup)$|^yaru-.*-backup$|^trigger-|^count|^prominent|^monitor-/;
const leaked = exported.filter(key => forbidden.test(key));
assert(leaked.length === 0, `Export to Code leaks personal/internal keys: ${leaked.join(', ')}`);
// The schema really has those keys, so the check above is meaningful.
for (const key of ['pause-reload', 'trigger-reload', 'count1', 'prominent1', 'monitor-width', 'pywal-backup', 'yaru-gtk-backup', 'yaru-icon-backup'])
    assert(settings.settings_schema.has_key(key), `schema is expected to define ${key}`);

assert(exported.length === keys.length, 'every profile key is exported exactly once');
for (const key of ['bgcolor', 'bguri', 'pywal-sync', 'set-yarutheme'])
    assert(key in data.main, `${key} belongs to the theme and must be in main`);
for (const key of ['palette1', 'candy1'])
    assert(key in data.enhanced, `${key} must be in enhanced`);

// prefs.js must build the code export from _getProfileKeys, not the full key list.
const prefsPath = GLib.build_filenamev([GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]),
    '..', 'bar-enhanced@mrvanguardia', 'prefs.js']);
const prefs = new TextDecoder().decode(GLib.file_get_contents(prefsPath)[1]);
const body = prefs.slice(prefs.indexOf('    exportToCode(window) {'), prefs.indexOf('const json = JSON.stringify', prefs.indexOf('    exportToCode(window) {')));
assert(body.length > 0, 'exportToCode() not found in prefs.js');
assert(body.includes("this._getProfileKeys('org.gnome.shell.extensions.bar-enhanced', this._settings)") &&
    body.includes('buildCodeProfile('), 'exportToCode() must use _getProfileKeys and buildCodeProfile');
assert(!body.includes('list_keys()'), 'exportToCode() must not read the unfiltered key list');

print(`Export to Code tests passed: ${exported.length} keys, none internal or personal.`);
