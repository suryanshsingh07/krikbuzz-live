import { Button } from '../components/Button.tsx';

interface Props {
  onNavigate: (path: string) => void;
}

export function NotFound({ onNavigate }: Props) {
  return (
    <main className="page notfound">
      <div className="notfound-code num">404</div>
      <h1 className="notfound-title">Not out... but not here either.</h1>
      <p className="panel-note">
        This page or match ID does not exist on the scorebook.
      </p>
      <div className="notfound-actions">
        <Button onClick={() => onNavigate('/')}>Go to home</Button>
        <Button variant="primary" onClick={() => onNavigate('/match/demo')}>
          Watch live match
        </Button>
      </div>
    </main>
  );
}
