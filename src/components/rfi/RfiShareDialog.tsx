// src/components/rfi/RfiShareDialog.tsx
//
// "Share live link" dialog for RFIs. Lets an owner create, copy and revoke read-only public links.
// THREE kinds of client link are available here:
//
//   1) Official link                 /share/rfi/TOKEN     RFI only
//   2) Client portal link            /client=rfi/TOKEN    RFI only (same token as link 1)
//   3) Project + RFIs link           /client=TOKEN        Project Overview + RFIs, exactly like the link the
//                                                          Projects page gives. It is a PROJECT share link: one
//                                                          token opens both views and revoking it stops both.
//
// Links 1 and 2 are made for either
//   • a whole project  (every EXTERNAL RFI of it, new RFIs appear automatically), or
//   • a single RFI
// Link 3 is always for the whole PROJECT the RFI(s) belong to (that is what "Project + RFIs" means).
//
// Built on the same shadcn Dialog the rest of the RFI module uses (the project
// version of this dialog relies on the Projects page's own CSS, which does not
// exist on the RFI page).

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Copy, ExternalLink, Lock, Share2, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  buildProjectRfiPortalUrl,
  buildRfiPortalShareUrl,
  buildRfiShareUrl,
  copyToClipboard,
  createRfiProjectLink,
  createRfiShareLink,
  formatDateTime,
  formatRelative,
  listRfiProjectLinks,
  listRfiShareLinks,
  revokeRfiProjectLink,
  revokeRfiShareLink,
  type RfiProjectLink,
  type RfiProjectLinkTarget,
  type RfiShareLink,
  type RfiShareTarget,
} from "@/lib/rfiShareApi";

const EXPIRY_OPTIONS: { value: string; label: string; days: number | null }[] = [
  { value: "never", label: "Never expires", days: null },
  { value: "7", label: "In 7 days", days: 7 },
  { value: "30", label: "In 30 days", days: 30 },
  { value: "90", label: "In 90 days", days: 90 },
];

const errMsg = (err: unknown): string =>
  err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.";

const LABEL_CLASS = "mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground";
const HEADING_CLASS =
  "mb-2 border-b border-border pb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground";

interface Props {
  /** null = closed */
  target: RfiShareTarget | null;
  onClose: () => void;
}

export function RfiShareDialog({ target, onClose }: Props) {
  // Keep the last target while the close animation runs, and give the inner
  // component a key so its state resets cleanly when reopened for another target.
  const lastTarget = useRef<RfiShareTarget | null>(null);
  if (target) lastTarget.current = target;
  const shown = target ?? lastTarget.current;

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        {shown && (
          <RfiShareDialogBody
            key={shown.scope === "PROJECT" ? `p:${shown.projectId}` : `r:${shown.rfiId}`}
            target={shown}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Small building blocks ───────────────────────────────────────────────────

/** The little 1 / 2 / 3 badge that tells the three links apart. */
function NumberBadge({ n }: { n: number }) {
  return (
    <span
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[9px] font-bold text-primary"
      aria-hidden="true"
    >
      {n}
    </span>
  );
}

/** One link: a read-only address box with Copy and Open-in-new-tab buttons. */
function LinkRow({
  number,
  label,
  url,
  copied,
  onCopy,
  copyTitle,
  openTitle,
}: {
  number: number;
  label: string;
  url: string;
  copied: boolean;
  onCopy: () => void;
  copyTitle: string;
  openTitle: string;
}) {
  return (
    <div>
      <p className={LABEL_CLASS}>
        <NumberBadge n={number} /> {label}
      </p>
      <div className="flex items-center gap-2">
        <input
          className="min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-[11px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          readOnly
          value={url}
          aria-label={`${label} URL`}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="h-8 w-8 shrink-0"
          title={copied ? "Copied!" : copyTitle}
          aria-label={copied ? `${label} copied` : copyTitle}
          onClick={onCopy}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </Button>
        <Button asChild size="icon" variant="outline" className="h-8 w-8 shrink-0" title={openTitle}>
          <a href={url} target="_blank" rel="noopener noreferrer" aria-label={openTitle}>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </Button>
      </div>
    </div>
  );
}

/** Expiry + last-viewed chips shared by every link card. */
function LinkChips({
  expired,
  expiresAt,
  lastViewedAt,
  extra,
}: {
  expired: boolean;
  expiresAt?: string | null;
  lastViewedAt?: string | null;
  extra?: string;
}) {
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      {expired ? (
        <span className="rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">
          Expired
        </span>
      ) : (
        <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          {expiresAt ? `Expires ${formatDateTime(expiresAt)}` : "Never expires"}
        </span>
      )}
      <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
        {lastViewedAt ? `Last viewed ${formatRelative(lastViewedAt)}` : "Not viewed yet"}
      </span>
      {extra && (
        <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          {extra}
        </span>
      )}
    </div>
  );
}

/** "Created by … · date" + the Revoke button with its inline confirmation. */
function LinkFooter({
  createdBy,
  createdAt,
  confirming,
  revoking,
  onAskRevoke,
  onKeep,
  onConfirmRevoke,
  revokeNote,
}: {
  createdBy?: string | null;
  createdAt?: string | null;
  confirming: boolean;
  revoking: boolean;
  onAskRevoke: () => void;
  onKeep: () => void;
  onConfirmRevoke: () => void;
  revokeNote: string;
}) {
  return (
    <>
      <p className="mt-2 text-[10px] text-muted-foreground">
        Created{createdBy ? ` by ${createdBy}` : ""}
        {createdAt ? ` · ${formatDateTime(createdAt)}` : ""}
      </p>

      <div className="mt-2 flex items-center justify-end gap-2">
        {confirming ? (
          <>
            <span className="mr-auto text-[11px] text-destructive">{revokeNote}</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-[11px]"
              disabled={revoking}
              onClick={onKeep}
            >
              Keep
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              className="h-7 text-[11px]"
              disabled={revoking}
              onClick={onConfirmRevoke}
            >
              {revoking ? "Revoking…" : "Yes, revoke"}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-[11px] text-destructive hover:text-destructive"
            onClick={onAskRevoke}
          >
            <Trash2 className="h-3 w-3" /> Revoke
          </Button>
        )}
      </div>
    </>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
      role="alert"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> <span>{message}</span>
    </div>
  );
}

// ─── The dialog itself ───────────────────────────────────────────────────────

function RfiShareDialogBody({ target }: { target: RfiShareTarget }) {
  // Links 1 + 2 (RFI only) — one row of rfi_share_links gives both addresses
  const [links, setLinks] = useState<RfiShareLink[] | null>(null);
  const [loadError, setLoadError] = useState("");

  // Link 3 (Project + RFIs) — a PROJECT share link
  const [projectLinks, setProjectLinks] = useState<RfiProjectLink[] | null>(null);
  const [projectLoadError, setProjectLoadError] = useState("");

  const [actionError, setActionError] = useState("");

  const [creating, setCreating] = useState<"rfi" | "project" | null>(null);
  const [expiry, setExpiry] = useState("30"); // safer default: links expire in 30 days unless "Never" is picked

  // Which button flashed "Copied" / is asking to revoke / is revoking. Keys: "o:<id>" official link,
  // "c:<id>" client portal RFI link, "p:<id>" project + RFIs link (for revoke: "r:<id>" / "pr:<id>").
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [revokingKey, setRevokingKey] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const copyTimerRef = useRef<number | undefined>(undefined);

  // Plain values (not the target object) drive the loading, so a parent that builds a new target object on every
  // render cannot make the dialog reload its links again and again.
  const isProject = target.scope === "PROJECT";
  const targetProjectId = target.scope === "PROJECT" ? target.projectId : null;
  const targetRfiId = target.scope === "RFI" ? target.rfiId : null;
  const targetProjectName = target.projectName;

  const projectTarget: RfiProjectLinkTarget = { projectId: targetProjectId, projectName: targetProjectName };

  // ── Load the existing active links for this target ──────────────────────
  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    const rfiTarget: RfiShareTarget =
      targetRfiId == null
        ? { scope: "PROJECT", projectId: targetProjectId as number, projectName: targetProjectName }
        : { scope: "RFI", rfiId: targetRfiId, rfiNumber: "", projectName: targetProjectName };

    listRfiShareLinks(rfiTarget)
      .then((res) => {
        if (!cancelled) setLinks(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(errMsg(err));
        setLinks([]);
      });

    listRfiProjectLinks({ projectId: targetProjectId, projectName: targetProjectName })
      .then((res) => {
        if (!cancelled) setProjectLinks(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setProjectLoadError(errMsg(err));
        setProjectLinks([]);
      });

    return () => {
      cancelled = true;
      mountedRef.current = false;
      window.clearTimeout(copyTimerRef.current);
    };
  }, [targetProjectId, targetRfiId, targetProjectName]);

  const flashCopied = (key: string) => {
    setCopiedKey(key);
    window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopiedKey(null), 1800);
  };

  /** Copies `text` and flashes the button `key`; shows the manual-copy hint when the browser refuses. */
  const copyAndFlash = async (text: string, key: string) => {
    if (!text) return;
    const ok = await copyToClipboard(text);
    if (!mountedRef.current) return;
    if (ok) {
      setActionError("");
      flashCopied(key);
    } else {
      setActionError("Couldn't copy automatically — select the link and copy it manually.");
    }
  };

  const expiryDays = () => EXPIRY_OPTIONS.find((o) => o.value === expiry)?.days ?? null;

  // ── Create: RFI-only link (links 1 + 2) ─────────────────────────────────
  const handleCreateRfiLink = async () => {
    if (creating) return;
    setCreating("rfi");
    setActionError("");
    try {
      const days = expiryDays();
      const created = await createRfiShareLink(
        target.scope === "PROJECT"
          ? { scope: "PROJECT", projectId: target.projectId, expiresInDays: days }
          : { scope: "RFI", rfiId: target.rfiId, expiresInDays: days }
      );
      if (!mountedRef.current) return;
      setLinks((prev) => [created, ...(prev ?? [])]);
      const copied = await copyToClipboard(buildRfiShareUrl(created.token));
      if (copied && mountedRef.current) flashCopied(`o:${created.id}`);
    } catch (err) {
      if (mountedRef.current) setActionError(errMsg(err));
    } finally {
      if (mountedRef.current) setCreating(null);
    }
  };

  // ── Create: Project + RFIs link (link 3) ────────────────────────────────
  const handleCreateProjectLink = async () => {
    if (creating) return;
    setCreating("project");
    setActionError("");
    try {
      const created = await createRfiProjectLink(projectTarget, expiryDays());
      if (!mountedRef.current) return;
      setProjectLinks((prev) => [created, ...(prev ?? [])]);
      const portalUrl = buildProjectRfiPortalUrl(created.token);
      if (portalUrl) {
        const copied = await copyToClipboard(portalUrl);
        if (copied && mountedRef.current) flashCopied(`p:${created.id}`);
      }
    } catch (err) {
      if (mountedRef.current) setActionError(errMsg(err));
    } finally {
      if (mountedRef.current) setCreating(null);
    }
  };

  // ── Revoke ──────────────────────────────────────────────────────────────
  const handleRevokeRfiLink = async (link: RfiShareLink) => {
    setRevokingKey(`r:${link.id}`);
    setActionError("");
    try {
      await revokeRfiShareLink(link.id);
      if (!mountedRef.current) return;
      setLinks((prev) => (prev ?? []).filter((l) => l.id !== link.id));
      setConfirmKey(null);
    } catch (err) {
      if (mountedRef.current) setActionError(errMsg(err));
    } finally {
      if (mountedRef.current) setRevokingKey(null);
    }
  };

  const handleRevokeProjectLink = async (link: RfiProjectLink) => {
    setRevokingKey(`pr:${link.id}`);
    setActionError("");
    try {
      await revokeRfiProjectLink(link.id);
      if (!mountedRef.current) return;
      setProjectLinks((prev) => (prev ?? []).filter((l) => l.id !== link.id));
      setConfirmKey(null);
    } catch (err) {
      if (mountedRef.current) setActionError(errMsg(err));
    } finally {
      if (mountedRef.current) setRevokingKey(null);
    }
  };

  const subtitle = isProject
    ? `All external RFIs · ${target.projectName}`
    : `${target.scope === "RFI" ? target.rfiNumber : ""} · ${target.projectName}`;

  const busy = creating !== null;
  // Links 2 and 3 are opened on the client portal. Without a portal address there is nothing to show for them.
  const portalConfigured = !!buildProjectRfiPortalUrl("x");

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-sm">
          <Share2 className="h-4 w-4" aria-hidden="true" /> Share live RFI link
        </DialogTitle>
        <DialogDescription className="text-xs">{subtitle}</DialogDescription>
      </DialogHeader>

      <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
        <div className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-muted/40 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Anyone with a link sees the status <strong className="text-foreground">live and read-only</strong> — no
            login, nothing they can change. Choose what to share:{" "}
            <strong className="text-foreground">links 1 and 2</strong> show only the RFIs
            {isProject ? " (new external RFIs appear automatically)" : ""};{" "}
            <strong className="text-foreground">link 3</strong> shows the Project Overview{" "}
            <strong className="text-foreground">and</strong> the RFIs of the project, like the link on the Projects
            page. Clients never see email addresses, email text, attachments or internal notes. Internal RFIs (iRFIs),
            drafts and anything still with the Checker or Owner are never shown — an RFI appears only after it has been
            sent to the client. You can revoke a link at any time.
          </span>
        </div>

        {actionError && <ErrorBanner message={actionError} />}

        {/* ═════════ RFI-only links (1 + 2) ═════════ */}
        <div>
          <p className={HEADING_CLASS}>RFI only — active links</p>
          {loadError && (
            <div className="mb-2">
              <ErrorBanner message={loadError} />
            </div>
          )}
          {links === null ? (
            <p className="py-2 text-xs text-muted-foreground" role="status">
              Loading…
            </p>
          ) : links.length === 0 ? (
            <p className="py-2 text-xs text-muted-foreground">No active RFI-only links yet. Create one below.</p>
          ) : (
            <div className="space-y-2.5">
              {links.map((link) => {
                const url = buildRfiShareUrl(link.token);
                const portalUrl = buildRfiPortalShareUrl(link.token);
                const revokeKey = `r:${link.id}`;
                return (
                  <div
                    key={link.id}
                    className={`rounded-lg border border-border bg-muted/30 p-3 ${link.expired ? "opacity-75" : ""}`}
                  >
                    {/* 1 */}
                    <LinkRow
                      number={1}
                      label="Official link (RFI only)"
                      url={url}
                      copied={copiedKey === `o:${link.id}`}
                      onCopy={() => copyAndFlash(url, `o:${link.id}`)}
                      copyTitle="Copy official link"
                      openTitle="Open the official client view in a new tab"
                    />

                    {/* 2 */}
                    {portalUrl ? (
                      <div className="mt-3">
                        <LinkRow
                          number={2}
                          label="Client portal link (RFI only)"
                          url={portalUrl}
                          copied={copiedKey === `c:${link.id}`}
                          onCopy={() => copyAndFlash(portalUrl, `c:${link.id}`)}
                          copyTitle="Copy client portal link"
                          openTitle="Open the client portal view in a new tab"
                        />
                      </div>
                    ) : null}

                    <LinkChips expired={link.expired} expiresAt={link.expiresAt} lastViewedAt={link.lastViewedAt} />

                    <LinkFooter
                      createdBy={link.createdBy}
                      createdAt={link.createdAt}
                      confirming={confirmKey === revokeKey}
                      revoking={revokingKey === revokeKey}
                      onAskRevoke={() => setConfirmKey(revokeKey)}
                      onKeep={() => setConfirmKey(null)}
                      onConfirmRevoke={() => handleRevokeRfiLink(link)}
                      revokeNote="Anyone using links 1 or 2 loses access immediately."
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ═════════ Project + RFIs links (3) ═════════ */}
        <div className="border-t border-border pt-4">
          <p className={HEADING_CLASS}>Project + RFIs — active links</p>
          <p className="mb-2 text-[11px] leading-relaxed text-muted-foreground">
            One link for the client: the Project Overview and, under a separate RFIs tab, the live RFIs of{" "}
            <strong className="text-foreground">{target.projectName}</strong>
            {!isProject && (
              <>
                {" "}
                — <strong className="text-foreground">all</strong> of the project's RFIs sent to the client, not only
                this one
              </>
            )}
            . It is the same link the Projects page gives.
          </p>

          {projectLoadError && (
            <div className="mb-2">
              <ErrorBanner message={projectLoadError} />
            </div>
          )}

          {!portalConfigured && (
            <p className="mb-2 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
              The client portal address isn't set up (<code>VITE_CLIENT_PORTAL_URL</code>), so links 2 and 3 can't be
              shown here yet.
            </p>
          )}

          {projectLinks === null ? (
            <p className="py-2 text-xs text-muted-foreground" role="status">
              Loading…
            </p>
          ) : projectLinks.length === 0 ? (
            <p className="py-2 text-xs text-muted-foreground">No active Project + RFIs links yet. Create one below.</p>
          ) : (
            <div className="space-y-2.5">
              {projectLinks.map((link) => {
                const portalUrl = buildProjectRfiPortalUrl(link.token);
                const revokeKey = `pr:${link.id}`;
                return (
                  <div
                    key={link.id}
                    className={`rounded-lg border border-border bg-muted/30 p-3 ${link.expired ? "opacity-75" : ""}`}
                  >
                    {/* 3 */}
                    {portalUrl ? (
                      <LinkRow
                        number={3}
                        label="Client portal link (Project Overview + RFIs)"
                        url={portalUrl}
                        copied={copiedKey === `p:${link.id}`}
                        onCopy={() => copyAndFlash(portalUrl, `p:${link.id}`)}
                        copyTitle="Copy Project + RFIs link"
                        openTitle="Open the Project + RFIs view in a new tab"
                      />
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Link ready, but no client portal address is configured to show it.
                      </p>
                    )}

                    <LinkChips
                      expired={link.expired}
                      expiresAt={link.expiresAt}
                      lastViewedAt={link.lastViewedAt}
                      extra={link.showDetails ? "Team & remarks shown" : "Team & remarks hidden"}
                    />

                    <LinkFooter
                      createdBy={link.createdBy}
                      createdAt={link.createdAt}
                      confirming={confirmKey === revokeKey}
                      revoking={revokingKey === revokeKey}
                      onAskRevoke={() => setConfirmKey(revokeKey)}
                      onKeep={() => setConfirmKey(null)}
                      onConfirmRevoke={() => handleRevokeProjectLink(link)}
                      revokeNote="Anyone using this link loses access to the project AND its RFIs immediately."
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ═════════ Create a new link ═════════ */}
        <div className="border-t border-border pt-4">
          <p className={HEADING_CLASS}>Create a new link</p>

          <div className="mb-3 max-w-xs space-y-1">
            <label
              className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground"
              htmlFor="rfi-sl-expiry"
            >
              Link expires
            </label>
            <Select value={expiry} onValueChange={setExpiry}>
              <SelectTrigger id="rfi-sl-expiry" className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EXPIRY_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value} className="text-xs">
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" className="gap-1.5" onClick={handleCreateRfiLink} disabled={busy}>
              <Share2 className="h-3.5 w-3.5" />{" "}
              {creating === "rfi" ? "Creating…" : "RFI only (links 1 + 2)"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={handleCreateProjectLink}
              disabled={busy}
            >
              <Share2 className="h-3.5 w-3.5" />{" "}
              {creating === "project" ? "Creating…" : "Project + RFIs (link 3)"}
            </Button>
          </div>
          <p className="mt-2.5 text-[11px] text-muted-foreground">
            The new link is copied to your clipboard automatically. The Project + RFIs link hides team names and
            remarks.
          </p>
        </div>
      </div>
    </>
  );
}