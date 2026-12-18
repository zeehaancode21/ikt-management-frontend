import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import { site } from "../content/site";
import { useTheme } from "../hooks/useTheme";
import { CLIENT_SHARE_TOKEN } from "../config";
import { useClientLink } from "../hooks/useClientLink";
import { latestOf, useSavedLinks } from "../hooks/useSavedLinks";

/**
 * The frame around every page: a Home tab and a Client tab always, plus a Projects and an RFIs tab once the person
 * has opened a link of that kind on this device. Opening a share link lands on its own tab, so the
 * client portal is what they see first and Home is one click away.
 */
export function Shell() {
  const { theme, toggle } = useTheme();
  // If the logo image can't load (offline, blocked), fall back to the square mark.
  const [logoFailed, setLogoFailed] = useState(false);
  const links = useSavedLinks();
  const { pathname } = useLocation();

  // The Client tab shows the client link, so it isn't repeated as a Projects / RFIs tab.
  const clientLink = useClientLink();
  const clientToken = clientLink?.token || CLIENT_SHARE_TOKEN;
  const latestProject = latestOf(links, "project");
  const project = latestProject && latestProject.token !== clientToken ? latestProject : undefined;
  const latestRfi = latestOf(links, "rfi");
  const rfi = latestRfi && latestRfi.token !== clientToken ? latestRfi : undefined;
  const onRfiPath = pathname.startsWith("/share/rfi/");
  // A /share/ link that is the client link itself belongs to the Client tab.
  const onClientToken =
    !!clientToken &&
    (pathname === `/share/${encodeURIComponent(clientToken)}` || pathname === `/share/rfi/${encodeURIComponent(clientToken)}`);
  const onProject = pathname.startsWith("/share/") && !onRfiPath && !onClientToken;

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="topbar no-print">
        <div className="wrap topbar-inner">
          <Link to="/client" className="brand" aria-label={`${site.companyName} ${site.portalName}, Client`}>
            {site.logoSrc && !logoFailed ? (
              <img className="brand-logo" src={site.logoSrc} alt="" onError={() => setLogoFailed(true)} referrerPolicy="no-referrer" />
            ) : (
              <span className="brand-mark" aria-hidden="true">
                {site.shortMark}
              </span>
            )}
            <span className="brand-text">
              <span className="brand-name">{site.companyName}</span>
              <span className="brand-sub">{site.portalName}</span>
            </span>
          </Link>

          <nav className="tabs" aria-label="Portal sections">
            <NavLink to="/home" className={({ isActive }) => `tab${isActive ? " is-active" : ""}`}>
              Home
            </NavLink>
            <NavLink to="/client" className={({ isActive }) => `tab${isActive || onClientToken || pathname.startsWith("/client") ? " is-active" : ""}`}>
              Client
            </NavLink>
            {project && (
              <NavLink to={`/share/${encodeURIComponent(project.token)}`} className={`tab${onProject ? " is-active" : ""}`}>
                Projects
              </NavLink>
            )}
            {rfi && (
              <NavLink to={`/share/rfi/${encodeURIComponent(rfi.token)}`} className={`tab${onRfiPath && !onClientToken ? " is-active" : ""}`}>
                RFIs
              </NavLink>
            )}
          </nav>

          <button
            type="button"
            className="icon-btn"
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Light mode" : "Dark mode"}
          >
            {theme === "dark" ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <main id="main" className="main">
        <Outlet />
      </main>

      <footer className="footer no-print">
        <div className="wrap footer-inner">
          <div className="footer-brand">
            <p className="footer-name">{site.legalName}</p>
            <p className="footer-tagline">{site.tagline}</p>
          </div>
          <address className="footer-contact">
            {site.address && <span>{site.address}</span>}
            <span className="footer-links">
              {site.contactPhone && <a href={`tel:${site.contactPhone.replace(/\s+/g, "")}`}>{site.contactPhone}</a>}
              {site.contactEmail && <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>}
              <a href={site.websiteUrl} target="_blank" rel="noopener noreferrer">
                {site.websiteLabel}
              </a>
            </span>
          </address>
          <p className="footer-note">
            This portal is read-only and private to the people we've shared it with. © {new Date().getFullYear()} {site.legalName}.
          </p>
        </div>
      </footer>
    </div>
  );
}