import Link from "next/link";

export default function NotFound() {
  return <main className="not-found"><span>🍽️</span><h1>페이지를 찾을 수 없어요</h1><p>메뉴가 치워졌거나 주소가 바뀌었을 수 있어요.</p><Link className="button primary" href="/">홈으로 돌아가기</Link></main>;
}
