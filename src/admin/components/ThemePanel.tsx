import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { ThemeSetting } from '../../types/database';
import { applyTheme, DEFAULT_THEME, normalizeBrandColor } from '../../utils/theme';
import { useAdmin } from '../AdminContext';
import { isHex, mix, themeProblems } from '../themeContrast';
import Button from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { LoadError, SkeletonRows } from '../ui/Feedback';
import { controlClass } from '../ui/Field';
import { actionError } from '../ui/format';
import Notice from '../ui/Notice';
import Tag from '../ui/Tag';

interface Colors { primary: string; accent: string; canvas: string }

const CUSTOM_NAME = 'Custom Workspace Palette';
const CUSTOM = 'custom';
const DEFAULTS: Colors = { primary: DEFAULT_THEME.primaryGreen, accent: DEFAULT_THEME.accentGold, canvas: DEFAULT_THEME.bgCream };
const FIELDS: { key: keyof Colors; label: string; hint: string }[] = [
  { key: 'primary', label: 'Main color', hint: 'Headers, buttons and the footer' },
  { key: 'accent', label: 'Highlight', hint: 'Main buttons and markers' },
  { key: 'canvas', label: 'Page background', hint: 'Behind everything' },
];

const colorsOf = (theme: ThemeSetting): Colors => ({
  primary: normalizeBrandColor(theme.primary_color),
  accent: normalizeBrandColor(theme.accent_color),
  canvas: theme.canvas_color,
});
const same = (a: Colors, b: Colors) => FIELDS.every(({ key }) => a[key].toLowerCase() === b[key].toLowerCase());

/** The website's three colors: pick a set or make one, look at it, then put it on the website. */
export default function ThemePanel() {
  const { showToast } = useAdmin();
  const [themes, setThemes] = useState<ThemeSetting[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState('');
  const [custom, setCustom] = useState<Colors>(DEFAULTS);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('theme_settings')
      .select('id, preset_name, primary_color, accent_color, canvas_color, is_active, created_at')
      .order('created_at');
    setFailed(Boolean(error));
    if (error) return;
    const list = (data ?? []) as ThemeSetting[];
    const active = list.find(theme => theme.is_active);
    setThemes(list);
    setChosen(active && active.preset_name !== CUSTOM_NAME ? active.id : CUSTOM);
    const saved = list.find(theme => theme.preset_name === CUSTOM_NAME) ?? active;
    if (saved) setCustom(colorsOf(saved));
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (failed) return <LoadError onRetry={load}>The colors could not be loaded.</LoadError>;
  if (!themes) return <div className="rounded-xl border border-line bg-card"><SkeletonRows rows={4} label="Loading the colors" /></div>;

  const live = themes.find(theme => theme.is_active);
  const preset = themes.find(theme => theme.id === chosen);
  const colors = preset ? colorsOf(preset) : custom;
  const valid = FIELDS.every(({ key }) => isHex(colors[key]));
  const isLive = Boolean(live && valid && same(colorsOf(live), colors));
  const problems = valid ? themeProblems(colors) : [];

  const use = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('activate_theme', preset ? { p_theme_id: preset.id } : {
      p_preset_name: CUSTOM_NAME, p_primary_color: colors.primary, p_accent_color: colors.accent, p_canvas_color: colors.canvas,
    });
    setBusy(false);
    setConfirming(false);
    const saved = data as ThemeSetting | null;
    if (error || !saved?.is_active) {
      showToast(actionError(error, 'The colors could not be saved. Try again.'), 'error');
      return;
    }
    applyTheme({ primaryGreen: saved.primary_color, accentGold: saved.accent_color, bgCream: saved.canvas_color });
    showToast('The website has new colors');
    void load();
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="rounded-xl border border-line bg-card p-4 sm:p-5">
        <fieldset>
          <legend className="pb-3 text-base font-bold text-ink">Pick a set</legend>
          <div className="space-y-1.5">
            {themes.filter(theme => theme.preset_name !== CUSTOM_NAME).map(theme => (
              <Option key={theme.id} name={theme.preset_name} colors={colorsOf(theme)} live={live?.id === theme.id} checked={chosen === theme.id} onChange={() => setChosen(theme.id)} />
            ))}
            <Option name="Your own colors" colors={custom} live={live?.preset_name === CUSTOM_NAME} checked={!preset} onChange={() => setChosen(CUSTOM)} />
          </div>
        </fieldset>

        {!preset && (
          <div className="mt-5 space-y-3 border-t border-line pt-4">
            {FIELDS.map(({ key, label, hint }) => (
              <div key={key} className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label={`${label} picker`}
                  value={isHex(custom[key]) ? custom[key] : DEFAULTS[key]}
                  onChange={event => setCustom({ ...custom, [key]: event.target.value })}
                  className="size-11 shrink-0 cursor-pointer rounded-lg border border-forest/25 bg-card p-1"
                />
                <label htmlFor={`theme-${key}`} className="min-w-0 flex-1 text-sm">
                  <span className="block font-semibold text-ink">{label}</span>
                  <span className="block text-ink-soft">{hint}</span>
                </label>
                <input
                  id={`theme-${key}`}
                  value={custom[key]}
                  maxLength={7}
                  spellCheck={false}
                  aria-invalid={!isHex(custom[key])}
                  onChange={event => setCustom({ ...custom, [key]: event.target.value.trim() })}
                  className={`${controlClass} w-28! tabular-nums aria-invalid:border-admin-danger`}
                />
              </div>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setCustom(DEFAULTS)}>Back to CCIS green and gold</Button>
          </div>
        )}
      </section>

      <section aria-label="Preview" className="space-y-4 lg:sticky lg:top-24">
        {valid ? <Preview colors={colors} /> : <Notice>Write each color as # and six letters or numbers, like #123524.</Notice>}
        {problems.map(problem => <Notice key={problem}>{problem}</Notice>)}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-soft">{isLive ? 'On the website now.' : 'Only you see this preview.'}</p>
          <Button variant="primary" disabled={isLive || !valid} onClick={() => setConfirming(true)}>Use on the website</Button>
        </div>
      </section>

      {confirming && (
        <ConfirmDialog title="Change the website's colors?" confirmLabel="Change colors" busy={busy} onConfirm={use} onClose={() => setConfirming(false)}>
          <p>Every visitor sees the new colors the next time they open a page. The admin changes too.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function Option({ name, colors, live, checked, onChange }: { name: string; colors: Colors; live: boolean; checked: boolean; onChange: () => void }) {
  return (
    <label className={`flex min-h-13 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 has-focus-visible:outline-2 has-focus-visible:outline-forest ${checked ? 'border-forest bg-mint' : 'border-forest/25 hover:bg-admin-bg'}`}>
      <input type="radio" name="website-colors" checked={checked} onChange={onChange} className="size-4.5 shrink-0 accent-forest" />
      <span className="min-w-0 flex-1 text-sm font-semibold text-ink">{name}</span>
      {live && <Tag tone="strong">On now</Tag>}
      <span aria-hidden="true" className="flex shrink-0">
        {FIELDS.map(({ key }, index) => <span key={key} className={`size-6 rounded-full border-2 border-card ring-1 ring-line ${index ? '-ml-1.5' : ''}`} style={{ backgroundColor: colors[key] }} />)}
      </span>
    </label>
  );
}

/** A small copy of the homepage in the chosen colors. */
function Preview({ colors }: { colors: Colors }) {
  const ink = mix(colors.primary, '#000000', 0.4);
  const deep = mix(colors.primary, '#000000', 0.7);
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-xl border border-line" style={{ backgroundColor: colors.canvas, color: ink }}>
      <div className="flex items-center justify-between gap-3 px-5 py-3">
        <span className="text-sm font-bold">CCIS</span>
        <span className="hidden gap-4 text-sm sm:flex"><span>Events</span><span>About</span><span>FAQ</span></span>
        <span className="rounded-full px-3 py-1.5 text-sm font-semibold text-white" style={{ backgroundColor: colors.primary }}>Sign in</span>
      </div>
      <div className="px-5 pt-6 pb-8">
        <p className="max-w-64 font-display text-2xl leading-tight font-bold">Code, create and connect with CCIS</p>
        <p className="mt-2 max-w-72 text-sm">Events, announcements and help for computing students.</p>
        <span className="mt-4 inline-block rounded-full px-4 py-2 text-sm font-bold" style={{ backgroundColor: colors.accent, color: deep }}>See events</span>
      </div>
      <div className="px-5 py-4 text-sm text-white" style={{ backgroundColor: colors.primary }}>
        CCIS Student Council <span className="font-semibold" style={{ color: colors.accent }}>Contact us</span>
      </div>
    </div>
  );
}
