import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { CLIENT_SHARE_TOKEN, EMBED_ORIGINS } from "../config";
import { parseShareInput, type ShareKind } from "../api/share";
import { setClientLink, useClientLink } from "../hooks/useClientLink";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import ProjectsPortal from "./ProjectsPortal";
import RfiPortal from "./RfiPortal";

type Found = { kind: ShareKind | "unknown"; token: string; url?: string };

/** A pasted value can be a bare token or a whole link. Returns the token (and the original address if it was one). */
function parseValue(value: string): Found | null {
  const parsed = parseShareInput(value);
  if (!parsed) return null;
  let url: string | undefined;
  try {
    const u = new URL(value.trim());
    if (u.protocol === "https:" || u.protocol === "http:") url = u.toString();
  } catch {
    /* a bare token: no original address */
  }
  return { ...parsed, url };
}

/** /client=TOKEN  (also /client/TOKEN) — the token is read straight from the address. */
function linkFromPath(pathname: string): Found | null {
  const m = pathname.match(/^\/client(?:=|\/)(.+)$/);
  if (!m) return null;
  let v = m[1];
  try {
    v = decodeURIComponent(v);
  } catch {
    /* use as is */
  }
  return parseValue(v);
}

/** /client?link=TOKEN  (also ?url= ?share= ?token= ?t=, or the whole link right after the ?) */
function linkFromSearch(search: string): Found | null {
  const params = new URLSearchParams(search);
  for (const key of ["link", "url", "share", "token", "t"]) {
    const v = params.get(key);
    const found = v ? parseValue(v) : null;
    if (found) return found;
  }
  const raw = search.replace(/^\?/, "");
  if (!raw) return null;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    /* use as is */
  }
  return parseValue(decoded);
}

/** The address of the original share page for a link, on one of the allowed sites. */
function embedUrlFor(l: Found): string {
  if (l.url) {
    try {
      const u = new URL(l.url);
      if (EMBED_ORIGINS.includes(u.origin) && u.pathname.startsWith("/share/")) return u.toString();
    } catch {
      /* fall through */
    }
  }
  return `${EMBED_ORIGINS[0]}/share/${l.kind === "rfi" ? "rfi/" : ""}${encodeURIComponent(l.token)}`;
}

/** Where a different link is entered: only here, in the Client section. */
function LinkForm() {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!parseValue(value)) {
      setError("That doesn't look like a link. Paste the whole link or just the token.");
      return;
    }
    setError("");
    navigate(`/client?link=${encodeURIComponent(value.trim())}`);
    setValue("");
  }

  return (
    <form className="client-linkform no-print" onSubmit={onSubmit} noValidate>
      <label htmlFor="client-link" className="sr-only">
        Use a different link
      </label>
      <input
        id="client-link"
        type="text"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          if (error) setError("");
        }}
        placeholder="Use a different link or token"
        aria-invalid={error ? true : undefined}
      />
      <button type="submit" className="btn-quiet" disabled={!value.trim()}>
        Open
      </button>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}

/**
 * The "Client" page. Which link it shows, in order:
 *   1. the token in the address:  /client=TOKEN   (or /client?link=TOKEN)
 *   2. the last link used in this browser
 *   3. the built-in link (VITE_CLIENT_SHARE_TOKEN / src/config.ts)
 * By default the original share page is shown exactly as it is; "Portal view" shows this
 * portal's own layout instead (that needs the backend set up, see README).
 */
export default function ClientPage() {
  const { pathname, search } = useLocation();
  const stored = useClientLink();
  const fromUrl = linkFromPath(pathname) ?? linkFromSearch(search);
  const [native, setNative] = useState(false);

  // A link in the address is remembered, so a plain /client keeps showing it.
  const urlToken = fromUrl?.token;
  const urlKind = fromUrl?.kind === "rfi" ? "rfi" : "project";
  const urlOriginal = fromUrl?.url;
  useEffect(() => {
    if (urlToken) setClientLink({ kind: urlKind, token: urlToken, url: urlOriginal });
  }, [urlToken, urlKind, urlOriginal]);

  const current: Found | null = fromUrl ?? stored ?? (CLIENT_SHARE_TOKEN ? { kind: "project", token: CLIENT_SHARE_TOKEN } : null);
  useDocumentTitle(current ? undefined : "Client");

  if (!current) {
    return (
      <div className="wrap page">
        <div className="state">
          <h1 className="state-title">No client link yet</h1>
          <p className="state-text">
            Open this page with your token, like <code>/client=&lt;your token&gt;</code>, or paste it below.
          </p>
          <LinkForm />
          <Link className="btn-quiet" to="/home">
            Go to Home
          </Link>
        </div>
      </div>
    );
  }

  const embedUrl = embedUrlFor(current);

  if (!native) {
    return (
      <div className="wrap page embed-page">
        <div className="embed-bar no-print">
          <LinkForm />
          <span className="embed-actions">
            <a className="btn-quiet" href={embedUrl} target="_blank" rel="noopener noreferrer">
              Open in new tab <ExternalLink size={14} aria-hidden="true" />
            </a>
            <button type="button" className="btn-quiet" onClick={() => setNative(true)}>
              Portal view
            </button>
          </span>
        </div>
        <iframe
          key={embedUrl}
          className="embed-frame"
          src={embedUrl}
          title="Client page"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
        />
      </div>
    );
  }

  const back = (
    <div className="wrap embed-bar no-print">
      <LinkForm />
      <button type="button" className="btn-quiet" onClick={() => setNative(false)}>
        Show original page
      </button>
    </div>
  );
  const view =
    current.kind === "rfi" ? (
      <RfiPortal key={`rfi-${current.token}`} fixedToken={current.token} />
    ) : (
      <ProjectsPortal key={`project-${current.token}`} fixedToken={current.token} />
    );
  return (
    <>
      {back}
      {view}
    </>
  );
}