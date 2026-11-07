// Profile organizer: orders exported settings by feature instead of a flat
// alphabetical list, so TXT/JSON profiles are readable when building or
// debugging themes. Pure module (no GI imports) so it can be unit tested.

const VARIANT_RE = /^(dark|light)-(.+)$/;
const VARIANT_RANK = { '': 0, dark: 1, light: 2 };

// Ordered: first matching rule wins. Rules match the key with any
// dark-/light- prefix removed, so variants land next to their base key.
const MAIN_CATEGORIES = [
    ['Modules', /^(bluetooth-battery|vitals|music-pill|dash-to-dock|notif-icons|hydro-widgets)-enabled$|^(immersive-music-theme|show-dashboard)$/],
    ['Hydro Widgets', /^hydro-/],
    ['Maximized Window', /-wmax$|^wmax/],
    ['Top Bar: Layout', /^(bartype|trilands-join|position|monitors|height|margin|set-bottom-margin|bottom-margin|hpad|vpad|set-fullscreen|fitts-widgets|monitor-(height|width)|set-overview|set-notifications|set-notif-position)$|^(width|radius)-/],
    ['Top Bar: Colors', /^(fgcolor|fgalpha|bgcolor2?|bgalpha2?|gradient|gradient-direction|iscolor|isalpha|boxcolor|boxalpha|autofg-bar)$/],
    ['Top Bar: Highlight', /^(hcolor|halpha|heffect|autohg-bar)$/],
    ['Top Bar: Border & Shadow', /^(shadow|shcolor|shalpha|bordertype|bradius|bwidth|bcolor|balpha|neon|neon-intensity)$/],
    ['Font', /^(default-)?font$/],
    ['Candybar', /^candy/],
    ['Quick Settings', /^quick-settings-|^(qtoggle-radius|qtile-border)$/],
    ['Menus', /^(mfg|mbg|smbg|mbcolor|mbalpha|mhcolor|mhalpha|mshcolor|mshalpha|mscolor|msalpha|menu|slider-|handle-border|autofg-menu|autohg-menu|apply-menu-|notif-radius)/],
    ['Wallpaper & Palette', /^(prominent|palette|count)\d+$|^(bgpalette|bguri|bg-change)$|^pywal-/],
    ['Auto Theme & Accent', /^(color-scheme|auto-bgalpha|system-accent-sync|apply-accent-shell|apply-all-shell|theme-app-grid|warning-color|destruct-color|success-color|focus-glow)$|^(autotheme|accent)-/],
    ['Dock', /^(dashdock-style|dbgcolor|dbgalpha|dbradius|disize|dborder|dshadow)$|^dock-/],
    ['Privacy', /^(privacy|screen)-/],
    ['GTK & Apps', /^(apply-gtk|apply-flatpak|hscd-color|headerbar-hint|hbar-gtk3only|sidebar-hint|sbar-gradient|card-hint|vw-color|view-hint|window-hint|traffic-light|set-yarutheme|corner-radius|enable-gtk-window-custom)$|^(gtk|yaru|winb)/],
    ['Internal', /^(pause-reload|import-export|reloadstyle|removestyle)$|^trigger-/],
];
const OTHER = 'Other';

const MAIN_SCHEMA = 'org.gnome.shell.extensions.bar-enhanced';
const INTERNAL_RE = MAIN_CATEGORIES.find(([name]) => name === 'Internal')[1];

// Keys that never travel in a profile: personal/device data and internal
// runtime state. Applied on export and on import (old profiles may still
// contain them).
const EXCLUDED_KEYS = {
    [MAIN_SCHEMA]: [
        INTERNAL_RE,
        /^(count|prominent)\d+$/,
        /^(monitor-width|monitor-height|default-font)$/,
        // Backups of the user's own GTK/icon themes and colors: they only
        // make sense on the machine that created them.
        /^(pywal-backup|yaru-gtk-backup|yaru-icon-backup)$/,
    ],
    'org.gnome.shell.extensions.dynamic-music-pill': [/^(playback-history|has-seen-first-hint)$/],
    'org.gnome.shell.extensions.bar-enhanced.gdm.main': [/^donation-dialog-shown$/],
};
const EXCLUDED_SCHEMAS = ['org.gnome.shell.extensions.bar-enhanced.gdm.window-state'];
// Note: bguri, dark-bguri, light-bguri and gdm.appearance background-image
// hold local file paths but ARE exported (they are part of the theme); the
// export dialog warns about it.

export function isSchemaExcludedFromProfile(schemaId) {
    return EXCLUDED_SCHEMAS.includes(schemaId);
}

export function isKeyExcludedFromProfile(schemaId, key) {
    if (isSchemaExcludedFromProfile(schemaId))
        return true;
    return (EXCLUDED_KEYS[schemaId] ?? []).some(re => re.test(key));
}

function splitVariant(key) {
    const m = VARIANT_RE.exec(key);
    return m ? { base: m[2], variant: m[1] } : { base: key, variant: '' };
}

// Natural compare: "candy2" < "candy10".
function naturalCompare(a, b) {
    const re = /(\d+)|(\D+)/g;
    const pa = a.match(re) ?? [];
    const pb = b.match(re) ?? [];
    for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
        const na = /^\d/.test(pa[i]), nb = /^\d/.test(pb[i]);
        let c;
        if (na && nb)
            c = Number(pa[i]) - Number(pb[i]);
        else
            c = pa[i] < pb[i] ? -1 : pa[i] > pb[i] ? 1 : 0;
        if (c !== 0)
            return c;
    }
    return pa.length - pb.length;
}

// Keeps base, dark- and light- variants of a key adjacent.
export function compareKeys(a, b) {
    const va = splitVariant(a), vb = splitVariant(b);
    return naturalCompare(va.base, vb.base) ||
        VARIANT_RANK[va.variant] - VARIANT_RANK[vb.variant];
}

export function categorizeKey(key) {
    const { base } = splitVariant(key);
    for (const [name, re] of MAIN_CATEGORIES) {
        if (re.test(base))
            return name;
    }
    return OTHER;
}

// Returns [[categoryName, [keys...]], ...]. With `categorize` false a single
// unnamed group is returned (used for the smaller sub-schemas).
export function groupKeys(keys, { categorize = true } = {}) {
    const sorted = [...keys].sort(compareKeys);
    if (!categorize)
        return [[null, sorted]];

    const order = [...MAIN_CATEGORIES.map(([name]) => name), OTHER];
    const buckets = new Map(order.map(name => [name, []]));
    for (const key of sorted)
        buckets.get(categorizeKey(key)).push(key);
    return order.filter(name => buckets.get(name).length)
        .map(name => [name, buckets.get(name)]);
}

export function orderKeys(keys, options) {
    return groupKeys(keys, options).flatMap(([, group]) => group);
}

// Builds one dconf-style section. `printValue(key)` returns the
// GVariant text for the key. Category headers are `#` comments, which the
// TXT importer and `dconf load` both ignore.
export function formatTxtSection(section, keys, printValue, options) {
    const lines = [`[${section}]`];
    for (const [name, group] of groupKeys(keys, options)) {
        if (name)
            lines.push('', `# --- ${name} ---`);
        for (const key of group)
            lines.push(`${key}=${printValue(key)}`);
    }
    return lines.join('\n');
}

// Data for "Export to Code": `keys` must already be filtered with
// isKeyExcludedFromProfile (prefs.js passes _getProfileKeys). Palette and
// candy colors go to `enhanced`, the rest to `main`, as the importer expects.
export function buildCodeProfile(keys, getValue) {
    const data = { main: {}, enhanced: {} };
    for (const key of keys) {
        const target = /^(palette|count|candy)/.test(key) ? data.enhanced : data.main;
        target[key] = getValue(key);
    }
    return data;
}
