import { Link } from 'react-router-dom';
import { useLang, formatDate } from '../hooks/useLang';
import { PageHead } from '../components/Blocks';
import { LEGAL, ORG } from '../legal/content';

// Renders the legal notice ("notice") or the privacy policy ("privacy") in the current language.
export default function Legal({ page }) {
  const { lang, to } = useLang();
  const texts = LEGAL[lang] ?? LEGAL.fr;
  const doc = texts[page];

  return (
    <>
      <PageHead eyebrow={ORG.name} title={doc.title} lead={doc.lead} />
      <section className="container" style={{ paddingBottom: 'var(--section-y)' }}>
        <div className="legal">
          {doc.sections.map((s) => (
            <article key={s.h} className="legal__section">
              <h2>{s.h}</h2>
              {s.list && (
                <ul>
                  {s.list.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
              {s.p?.map((text) =>
                s.privacyLink ? (
                  <p key={text}>
                    <Link to={to('/confidentialite')}>{text}</Link>
                  </p>
                ) : (
                  <p key={text}>{text}</p>
                ),
              )}
            </article>
          ))}
          <p className="muted small">
            {texts.updated} : {formatDate(ORG.updatedAt, lang)}
          </p>
        </div>
      </section>
    </>
  );
}
