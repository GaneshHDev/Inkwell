import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="s-header">
      <div className="wrap s-header-inner">
        <Link href="/" className="s-brand">
          <span className="brand-mark" />
          Inkwell
        </Link>
        <nav className="s-nav" aria-label="Main">
          <a href="/#features">Features</a>
          <a href="/#privacy">Privacy</a>
          <Link href="/app">Sign in</Link>
          <Link href="/app?signup=1" className="s-btn primary small">
            Start writing
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="s-footer">
      <div className="wrap s-footer-inner">
        <span className="s-brand small">
          <span className="brand-mark" />
          Inkwell
        </span>
        <nav aria-label="Footer">
          <Link href="/privacy">Privacy policy</Link>
          <Link href="/app">Sign in</Link>
        </nav>
        <span className="s-copy">© {new Date().getFullYear()} Inkwell</span>
      </div>
    </footer>
  );
}
