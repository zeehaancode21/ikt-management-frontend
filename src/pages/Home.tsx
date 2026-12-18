import { Link } from "react-router-dom";
import { site } from "../content/site";
import { StatusBadge } from "../components/StatusBadge";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export default function Home() {
  useDocumentTitle(null);

  return (
    <>
      <section className="hero">
        <div className="wrap hero-inner">
          <div className="hero-copy">
            <h1 className="hero-title">{site.hero.title}</h1>
            <p className="hero-intro">{site.hero.intro}</p>
          </div>

          <div className="hero-side">
            <Link className="btn-solid" to="/client">
              View your project
            </Link>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="stages-title">
        <div className="wrap">
          <h2 id="stages-title" className="section-title">
            How a project moves
          </h2>
          <p className="section-intro">
            Every job passes through the same stages. Your project page shows where yours stands.
          </p>
          <ol className="gridline">
            {site.stages.map((s, i) => (
              <li key={s.title}>
                <span className="bubble" aria-hidden="true">
                  {LETTERS[i]}
                </span>
                <h3>
                  <span className="sr-only">Stage {LETTERS[i]}: </span>
                  {s.title}
                </h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section section-tint" aria-labelledby="rfi-title">
        <div className="wrap split">
          <div>
            <h2 id="rfi-title" className="section-title">
              {site.rfi.title}
            </h2>
            <p className="section-intro">{site.rfi.intro}</p>
            <ol className="steps">
              {site.rfi.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <p className="note">{site.rfi.note}</p>
          </div>

          <div>
            <h3 className="legend-title">What an RFI status means</h3>
            <dl className="legend">
              <div>
                <dt>
                  <StatusBadge tone="warn">Awaiting response</StatusBadge>
                </dt>
                <dd>We're waiting for your reply. Sent, open and resubmitted RFIs show here too.</dd>
              </div>
              <div>
                <dt>
                  <StatusBadge tone="info">Response received</StatusBadge>
                </dt>
                <dd>Your reply has arrived and we're working on it. Under review and partially answered are in this group.</dd>
              </div>
              <div>
                <dt>
                  <StatusBadge tone="bad">Reopened</StatusBadge>
                </dt>
                <dd>A closed RFI that was opened again, or one marked outstanding. It needs attention.</dd>
              </div>
              <div>
                <dt>
                  <StatusBadge tone="ok">Closed</StatusBadge>
                </dt>
                <dd>Resolved. No further action is needed.</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="terms-title">
        <div className="wrap split">
          <div>
            <h2 id="terms-title" className="section-title">
              Terms you'll see
            </h2>
            <dl className="glossary">
              {site.glossary.map((g) => (
                <div key={g.term}>
                  <dt>{g.term}</dt>
                  <dd>{g.meaning}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div>
            <h2 className="section-title">Change orders</h2>
            <p className="section-intro">
              A change order records work that falls outside the original scope. Each one shows its number, a description, its status and
              amount, and the dates and percentages for each stage it has reached.
            </p>
            <dl className="legend">
              <div>
                <dt>
                  <StatusBadge tone="warn">Pending</StatusBadge>
                </dt>
                <dd>Waiting for your approval.</dd>
              </div>
              <div>
                <dt>
                  <StatusBadge tone="ok">Approved</StatusBadge>
                </dt>
                <dd>Agreed. The work and the amount go ahead.</dd>
              </div>
              <div>
                <dt>
                  <StatusBadge tone="bad">Rejected</StatusBadge>
                </dt>
                <dd>Not agreed. Your project manager will follow up.</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section className="section section-tint" aria-labelledby="team-title">
        <div className="wrap">
          <h2 id="team-title" className="section-title">
            {site.team.title}
          </h2>
          <p className="section-intro">{site.team.intro}</p>
          <ul className="roles">
            {site.team.roles.map((r) => (
              <li key={r.role}>
                <h3>{r.role}</h3>
                <p>{r.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section-tint" aria-labelledby="about-title">
        <div className="wrap split">
          <div>
            <h2 id="about-title" className="section-title">
              {site.about.title}
            </h2>
            {site.about.paragraphs.map((t) => (
              <p key={t} className="section-intro">
                {t}
              </p>
            ))}
            <p className="about-contact">
              <a href={site.websiteUrl} target="_blank" rel="noopener noreferrer">
                {site.websiteLabel}
              </a>
              {site.contactEmail && <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>}
              {site.contactPhone && <a href={`tel:${site.contactPhone.replace(/\s+/g, "")}`}>{site.contactPhone}</a>}
            </p>
          </div>
          <div>
            <h3 className="legend-title">{site.about.servicesTitle}</h3>
            <dl className="legend">
              {site.about.services.map((sv) => (
                <div key={sv.title}>
                  <dt>{sv.title}</dt>
                  <dd>{sv.text}</dd>
                </div>
              ))}
            </dl>
            <h3 className="legend-title about-tools-title">{site.about.toolsTitle}</h3>
            <ul className="chips">
              {site.about.tools.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="faq-title">
        <div className="wrap faq-wrap">
          <h2 id="faq-title" className="section-title">
            Common questions
          </h2>
          <div className="faq">
            {site.faq.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}