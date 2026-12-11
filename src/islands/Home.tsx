/**
 * The home page is one bookmarkable subject directory. CSverse is a document link,
 * not a filter. The other links keep native new-tab/history behaviour and all
 * original lesson rows come from the catalogue; nothing is copied by hand.
 */
import { useEffect, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { LazyMotion, MotionConfig, domMax } from 'motion/react';
import type { Catalogue, FolderItem, LessonItem } from '@lib/catalogue';
import SearchBox from './SearchBox';
import { Icon, plural } from './ui';
import './islands.css';
import './home.css';

const sections = [
  ['maths', 'Maths'], ['physics', 'Physics'], ['chemistry', 'Chemistry'],
  ['english', 'English'], ['computer-science', 'Computer Science'], ['others', 'Others'],
] as const;
type Section = typeof sections[number][0];
type Kind = 'all' | 'live' | 'read';
const formats = [['all', 'All'], ['live', 'Interactive'], ['read', 'Reading']] as const;

function sectionOf(slug: string): Section {
  if (slug === 'coding' || slug === 'technology' || slug === 'front-end') return 'computer-science';
  return sections.find(([key]) => key === slug)?.[0] ?? 'others';
}

function sectionFromHash(hash: string, subjects: FolderItem[]): Section {
  if (!hash.startsWith('#s-')) return 'maths';
  const slug = hash.slice(3);
  return sections.find(([key]) => key === slug)?.[0]
    ?? (subjects.some(s => s.slug === slug) ? sectionOf(slug) : 'maths');
}

function moveAcrossLinks(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const links = [...event.currentTarget.querySelectorAll<HTMLAnchorElement>('a[href]')];
  const i = links.indexOf(event.target as HTMLAnchorElement);
  if (i < 0) return;
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? links.length - 1
    : event.key === 'ArrowRight' ? (i + 1) % links.length
    : event.key === 'ArrowLeft' ? (i + links.length - 1) % links.length : -1;
  if (next !== -1) { event.preventDefault(); links[next].focus(); }
}

export default function Home({ data, mapHref }: { data: Catalogue; mapHref: string }) {
  const [subject, setSubject] = useState<Section>('maths');
  const [kind, setKind] = useState<Kind>('all');
  const [hydrated, setHydrated] = useState(false);
  const reader = data.subjects.find(s => s.slug === 'csverse')?.lessons.find(l => l.id === 'coding-csverse-reader');
  const folders = data.subjects.filter(s => s.slug !== 'csverse');
  const keep = (l: LessonItem) => kind === 'all' || (kind === 'live') === l.interactive;
  useEffect(() => {
    const sync = () => setSubject(sectionFromHash(window.location.hash, data.subjects));
    sync(); setHydrated(true);
    window.addEventListener('hashchange', sync); window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, [data.subjects]);

  function openSection(event: MouseEvent<HTMLAnchorElement>, key: Section) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const hash = '#s-' + key;
    if (window.location.hash !== hash) history.pushState(null, '', hash);
    setSubject(key);
  }

  if (!reader) throw new Error('CSverse Reader is missing from its catalogue section.');
  return <>
    <header className="catalogue-intro">
      <div><h1 className="catalogue-title">Learning Library</h1>
        <p className="catalogue-lead">Choose a subject, or search the whole library.</p></div>
      <div className="search-wrap"><MotionConfig reducedMotion="user"><LazyMotion features={domMax} strict><SearchBox lessons={data.lessons} /></LazyMotion></MotionConfig></div>
    </header>
    <section id="library" className="library" aria-label="Lesson catalogue">
      <nav className="subject-nav" aria-label="Library subjects" onKeyDown={moveAcrossLinks}>
        <a className="subject-link reader-link" href={reader.href}
          title="Open the full CSverse Reader (about 60 MB on first visit)">CSverse <Icon name="arrow" size={15} /></a>
        {sections.map(([key, label]) => <a key={key} className="subject-link" href={'#s-' + key}
          aria-current={hydrated && subject === key ? 'location' : undefined} onClick={e => openSection(e, key)}>{label}</a>)}
      </nav>
      <div className="format-bar">
        <fieldset className="format-switch"><legend className="sr-only">Kind of lesson</legend>
          {formats.map(([key, label]) => <label key={key}>
            <input type="radio" name="lesson-format" value={key} checked={kind === key} onChange={() => setKind(key)} />
            <span>{label}</span>
          </label>)}
        </fieldset>
      </div>
      <div className="catalogue-panels" data-hydrated={hydrated ? 'yes' : undefined}>
        {sections.map(([key,label]) => {
          const members = folders.filter(s => sectionOf(s.slug) === key);
          const n = members.reduce((sum,s) => sum + flatten(s).filter(keep).length, 0);
          return <section key={key} id={'s-' + key} className="catalogue-panel" data-active={subject === key ? 'yes' : undefined} aria-label={label}>
            <div className={members.length === 1 && n ? "catalogue-caption sr-only" : "catalogue-caption"}><h2>{label}</h2><span className="meta" role="status">
              {kind === 'all' ? plural(n, 'lesson') : kind === 'live' ? plural(n, 'interactive lesson') : plural(n, 'reading lesson')}
            </span></div>
            {n ? <><div className="subjects">{members.filter(s => flatten(s).some(keep)).map(s =>
              <SubjectBlock key={s.path} s={s} keep={keep} filtered={kind !== 'all'} alias={s.slug !== key} />)}</div>
              <p className="catalogue-empty fallback-empty">No lessons of this format in {label} yet.</p></>
              : <p className="catalogue-empty">No {kind === 'read' ? 'reading lessons' : kind === 'live' ? 'interactive lessons' : 'lessons'} in {label} yet.</p>}
          </section>;
        })}
      </div>
      <p className="lib-foot">Prefer a picture of everything? <a href={mapHref}>Open the library map <Icon name="arrow" size={16} /></a></p>
    </section>
  </>;
}

interface Group { title: string | null; href?: string; lessons: LessonItem[] }

const flatten = (f: FolderItem): LessonItem[] => [...f.lessons, ...f.folders.flatMap(flatten)];

/** A subject's lessons in reading order: its own lessons first ("General"), then each topic. */
function groupsOf(s: FolderItem): Group[] {
  const out: Group[] = [];
  if (s.lessons.length) out.push({ title: s.folders.length ? 'General' : null, lessons: s.lessons });
  for (const f of s.folders) out.push({ title: f.title, href: f.href, lessons: flatten(f) });
  return out;
}

function SubjectBlock({ s, keep, filtered, alias }: { s: FolderItem; keep: (l: LessonItem) => boolean; filtered: boolean; alias?: boolean }) {
  const groups = groupsOf(s).map((g) => ({ ...g, lessons: g.lessons.filter(keep) })).filter((g) => g.lessons.length);
  const n = groups.reduce((sum, g) => sum + g.lessons.length, 0);
  return (
    <section id={alias ? `s-${s.slug}` : undefined} data-accent={s.accent} className={`subj${n ? '' : ' is-empty'}`} aria-labelledby={`t-${s.slug}`}>
      <header className="subj-head">
        <span className="subj-icon" aria-hidden="true">{s.icon ?? '📁'}</span>
        <div className="subj-text">
          <h3 id={`t-${s.slug}`} className="subj-title"><a href={s.href}>{s.title}</a></h3>
          {s.blurb && <p className="subj-blurb">{s.blurb}</p>}
        </div>
        <span className="subj-n">{n ? plural(n, 'lesson') : filtered ? 'None of this kind' : 'Coming soon'}</span>
      </header>
      {groups.length > 0 && (
        <div className="subj-body">
          {groups.map((g) => (
            <div key={g.title ?? 'all'} className="grp">
              {g.title && <h4 className="grp-title">{g.href ? <a href={g.href}>{g.title}</a> : g.title}</h4>}
              <ul className="lrows" role="list">
                {g.lessons.map((l) => <li key={l.id} data-format={l.interactive ? "live" : "read"}><LessonRow l={l} /></li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function LessonRow({ l }: { l: LessonItem }) {
  return (
    <a className="lrow" href={l.href}>
      <span className={`lrow-kind${l.interactive ? ' live' : ''}`} aria-hidden="true"><Icon name={l.interactive ? 'spark' : 'book'} size={18} /></span>
      <span className="lrow-text">
        <span className="lrow-title">{l.title}</span>
        <span className="lrow-meta">{l.interactive ? 'Interactive' : `Read${l.minutes ? ` · ${l.minutes} min` : ''}`}</span>
      </span>
      <span className="lrow-go" aria-hidden="true"><Icon name="chevron" size={18} /></span>
    </a>
  );
}
