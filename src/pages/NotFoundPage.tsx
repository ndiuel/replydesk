import { Link } from "react-router-dom";
import { ArrowLeft, Compass } from "lucide-react";
import { LogoMark } from "../components/Logo";

export default function NotFoundPage() {
  return (
    <div className="notfound-page">
      <div className="notfound-card">
        <LogoMark size={46} />
        <span className="eyebrow">404 · Off the map</span>
        <h1>This page isn't in the workspace.</h1>
        <p>The link may be old, or the page may have moved. Head back to the dashboard or the public landing page.</p>
        <div className="notfound-actions">
          <Link to="/app/overview" className="btn btn-primary"><Compass size={15} /> Go to overview</Link>
          <Link to="/" className="btn btn-secondary"><ArrowLeft size={15} /> Back to home</Link>
        </div>
      </div>
    </div>
  );
}
