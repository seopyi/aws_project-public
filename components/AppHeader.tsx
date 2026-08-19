import Link from "next/link";

type Props = {
  accessibility?: boolean;
  onAccessibility?: () => void;
  partner?: boolean;
};

export function AppHeader({ accessibility = false, onAccessibility, partner = false }: Props) {
  return (
    <header className="topbar">
      <Link className="brand" href="/" aria-label="먹어도돼 홈">
        <img src="/logo-mark.svg" alt="" width="42" height="42" />
        <span><strong>먹어도돼</strong><small>EatSafe Korea</small></span>
      </Link>
      <nav aria-label="주요 메뉴">
        {onAccessibility && (
          <button className={`nav-button ${accessibility ? "active" : ""}`} type="button" onClick={onAccessibility} aria-pressed={accessibility}>
            <span aria-hidden="true">◉</span> 큰 글씨·음성
          </button>
        )}
        <Link className="nav-link" href={partner ? "/" : "/partner"}>{partner ? "손님 화면" : "사장님 포털"}</Link>
      </nav>
    </header>
  );
}
