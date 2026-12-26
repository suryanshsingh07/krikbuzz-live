interface Props {
  theme?: 'light' | 'dark';
}

export function Footer({ theme = 'light' }: Props) {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <span className="footer-brand">
          <img
            src={theme === 'dark' ? '/favicon-dark.png' : '/favicon.png'}
            alt=""
            className="footer-logo"
          />
          <span>
            <strong>Krikbuzz Live</strong> · Real-time cricket match centre
          </span>
        </span>
        <span className="footer-credit">
          Built by{' '}
          <a
            href="https://suryanshsingh.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="footer-link"
          >
            Suryansh Singh
          </a>
        </span>
      </div>
    </footer>
  );
}
