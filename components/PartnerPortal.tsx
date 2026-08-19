"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import type { DataSourceStatus, MenuItem, Question } from "@/lib/types";

function formatPrice(price: number) {
  return new Intl.NumberFormat("ko-KR").format(price) + "원";
}

export default function PartnerPortal() {
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [tab, setTab] = useState<"dashboard" | "menu" | "qr">("dashboard");
  const [sources, setSources] = useState<DataSourceStatus[]>([]);
  const [checkingSources, setCheckingSources] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [menuResponse, questionResponse] = await Promise.all([
      fetch("/api/menu/seoul-table", { cache: "no-store" }),
      fetch("/api/questions?storeId=seoul-table", { cache: "no-store" }),
    ]);
    const menuData = (await menuResponse.json()) as { menus: MenuItem[] };
    const questionData = (await questionResponse.json()) as { questions: Question[] };
    setMenus(menuData.menus ?? []);
    setQuestions(questionData.questions ?? []);
  }, []);

  const loadSources = useCallback(async () => {
    setCheckingSources(true);
    try {
      const response = await fetch("/api/integrations/health", { cache: "no-store" });
      const data = (await response.json()) as { sources?: DataSourceStatus[] };
      setSources(data.sources ?? []);
    } finally {
      setCheckingSources(false);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadSources();
    const timer = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(timer);
  }, [load, loadSources]);

  const pending = questions.filter((question) => question.status === "pending");
  const coverage = menus.length ? Math.round((menus.filter((menu) => menu.verifiedAt).length / menus.length) * 100) : 0;
  const recentAnswered = questions.filter((question) => question.status === "answered").slice(0, 4);
  const menuMap = useMemo(() => new Map(menus.map((menu) => [menu.id, menu])), [menus]);

  async function answer(question: Question, value: boolean) {
    setBusy(question.id);
    try {
      const response = await fetch(`/api/questions/${question.id}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer: value }),
      });
      if (!response.ok) throw new Error("답변을 저장하지 못했습니다.");
      setNotice("답변을 저장했습니다. 손님 화면에 3초 안에 반영됩니다.");
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "오류가 발생했습니다.");
    } finally {
      setBusy(null);
    }
  }

  async function verify(menuId: string) {
    setBusy(menuId);
    const response = await fetch(`/api/menu/seoul-table/${menuId}/verify`, { method: "POST" });
    setNotice(response.ok ? "메뉴를 매장 검증 완료 상태로 변경했습니다." : "검증 정보를 저장하지 못했습니다.");
    await load();
    setBusy(null);
  }

  async function reset() {
    if (!window.confirm("질문과 검증 상태를 최초 데모 상태로 되돌릴까요?")) return;
    setBusy("reset");
    await fetch("/api/demo/reset", { method: "POST" });
    await load();
    setNotice("데모 데이터를 초기화했습니다.");
    setBusy(null);
  }

  return (
    <div className="partner-shell">
      <AppHeader partner />
      <div className="partner-frame">
        <aside className="sidebar">
          <div className="store-profile"><span>ㅎ</span><div><strong>홍길동 식당</strong><small>Seoul Table</small></div></div>
          <nav aria-label="파트너 메뉴">
            <button className={tab === "dashboard" ? "active" : ""} onClick={() => setTab("dashboard")} type="button"><span>▦</span> 대시보드{pending.length > 0 && <i>{pending.length}</i>}</button>
            <button className={tab === "menu" ? "active" : ""} onClick={() => setTab("menu")} type="button"><span>☷</span> 메뉴 관리</button>
            <button className={tab === "qr" ? "active" : ""} onClick={() => setTab("qr")} type="button"><span>▣</span> QR 코드</button>
          </nav>
          <div className="side-help"><span>💡</span><strong>한 번의 확인이<br/>다음 손님을 도와요.</strong><small>확인된 정보는 메뉴 데이터에 계속 남습니다.</small></div>
        </aside>

        <main className="partner-main">
          <header className="partner-heading"><div><span className="eyebrow">PARTNER PORTAL</span><h1>{tab === "dashboard" ? "오늘의 매장 현황" : tab === "menu" ? "메뉴 관리" : "손님용 QR 코드"}</h1><p>{tab === "dashboard" ? "손님 질문에 답하고 검증 커버리지를 높여보세요." : tab === "menu" ? "AI가 추출한 재료를 확인하고 메뉴를 검증하세요." : "테이블에 비치하면 손님이 설치 없이 바로 접속합니다."}</p></div><button className="button ghost small" type="button" onClick={reset} disabled={busy === "reset"}>↻ 데모 초기화</button></header>
          {notice && <div className="notice" role="status">{notice}<button type="button" onClick={() => setNotice("")} aria-label="알림 닫기">×</button></div>}

          {tab === "dashboard" && <>
            <section className="metric-grid">
              <article><span className="metric-icon orange">🔔</span><div><small>대기 중 질문</small><strong>{pending.length}<i>건</i></strong><em>{pending.length ? "지금 답변해 주세요" : "모두 답변했어요"}</em></div></article>
              <article><span className="metric-icon green">✓</span><div><small>검증 커버리지</small><strong>{coverage}<i>%</i></strong><em>{menus.filter((menu) => menu.verifiedAt).length} / {menus.length}개 메뉴</em></div></article>
              <article><span className="metric-icon blue">👥</span><div><small>오늘 메뉴 조회</small><strong>48<i>회</i></strong><em>데모 지표</em></div></article>
            </section>

            <section className="portal-card source-status-card">
              <div className="source-status-title"><div><span>⌁</span><div><h2>알레르겐 데이터 소스</h2><p>API 키는 서버 환경변수에서만 읽고 화면에는 노출하지 않습니다.</p></div></div><button className="button ghost small" type="button" onClick={loadSources} disabled={checkingSources}>{checkingSources ? "확인 중…" : "연결 확인"}</button></div>
              <div className="source-status-grid">{sources.length === 0 ? <p>연결 상태를 확인하고 있어요.</p> : sources.map((source) => <article key={source.id}><span className={`source-state ${source.healthy ? "ok" : source.configured ? "degraded" : "waiting"}`}>{source.healthy ? "✓" : source.configured ? "!" : "○"}</span><div><strong>{source.name}</strong><small>{source.message}</small></div><em>{source.mode === "live" ? "LIVE" : source.mode === "fixture" ? "FIXTURE" : "BUILT-IN"}</em></article>)}</div>
            </section>

            <section className="portal-card urgent-card">
              <div className="card-title"><div><span>🔔</span><div><h2>손님 질문</h2><p>새 질문은 3초마다 자동으로 들어옵니다.</p></div></div>{pending.length > 0 && <strong>{pending.length} NEW</strong>}</div>
              {pending.length === 0 ? <div className="empty-state"><span>✓</span><h3>대기 중인 질문이 없어요</h3><p>손님 화면에서 ‘사장님께 물어보기’를 눌러 데모해 보세요.</p></div> : <div className="question-list">{pending.map((question) => { const menu = menuMap.get(question.menuId); return <article className="question-card" key={question.id}><div className="question-menu"><span>{menu?.emoji ?? "🍽️"}</span><div><small>방금 전 · 손님 질문</small><h3>{menu?.name ?? question.menuId}</h3><p>{question.textKo}</p></div></div><div className="answer-box"><span>질문 내용을 확인하고 답해주세요.</span><div><button className="answer no" type="button" disabled={busy === question.id} onClick={() => answer(question, false)}>아니오</button><button className="answer yes" type="button" disabled={busy === question.id} onClick={() => answer(question, true)}>예</button></div></div></article>; })}</div>}
            </section>

            <section className="portal-card activity-card"><div className="card-title"><div><span>✓</span><div><h2>최근 답변</h2><p>검증 결과가 손님 메뉴에 반영된 내역입니다.</p></div></div></div>{recentAnswered.length === 0 ? <p className="muted-center">아직 답변 내역이 없습니다.</p> : <div className="activity-list">{recentAnswered.map((question) => <div key={question.id}><span className={question.answer ? "dot danger" : "dot safe"}/><p><strong>{menuMap.get(question.menuId)?.name}</strong> · {question.answer ? "사용함" : "사용하지 않음"}</p><time>{question.answeredAt ? new Date(question.answeredAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) : ""}</time></div>)}</div>}</section>
          </>}

          {tab === "menu" && <section className="portal-card menu-admin"><div className="admin-banner"><div><span>🧾</span><p><strong>메뉴판 분석 완료</strong><small>AI 추정 정보는 검증 전까지 손님에게 ‘확인 필요’로 표시됩니다.</small></p></div><button className="button primary small" type="button">메뉴판 다시 올리기</button></div><div className="table-wrap"><table><thead><tr><th>메뉴</th><th>가격</th><th>AI 추정 재료</th><th>검증 상태</th><th><span className="sr-only">작업</span></th></tr></thead><tbody>{menus.map((menu) => <tr key={menu.id}><td><span className="table-food">{menu.emoji}</span><strong>{menu.name}<small>{menu.nameEn}</small></strong></td><td>{formatPrice(menu.price)}</td><td><div className="mini-tags">{menu.ingredients.slice(0, 3).map((item) => <span key={item.name}>{item.name}</span>)}</div></td><td>{menu.verifiedAt ? <span className="state verified">✓ 확인 완료</span> : <span className="state waiting">△ 확인 필요</span>}</td><td>{menu.verifiedAt ? <button className="icon-button" type="button" aria-label={`${menu.name} 편집`}>✎</button> : <button className="verify-button" type="button" onClick={() => verify(menu.id)} disabled={busy === menu.id}>검증하기</button>}</td></tr>)}</tbody></table></div></section>}

          {tab === "qr" && <section className="qr-layout"><div className="portal-card qr-card"><span className="eyebrow">TABLE QR</span><h2>Scan for<br/>EatSafe Menu</h2><img src="/api/stores/seoul-table/qr" alt="홍길동 식당 손님 메뉴로 연결되는 QR 코드"/><p>카메라로 스캔하면 앱 설치 없이<br/>개인 맞춤 메뉴가 열립니다.</p><div className="qr-brand"><img src="/logo-mark.svg" alt=""/>먹어도돼</div></div><div className="portal-card qr-guide"><span className="round-icon">📱</span><h2>테이블마다 하나씩 놓아주세요</h2><ul><li><span>1</span><div><strong>QR 코드를 인쇄해요</strong><small>A6 크기 테이블 스탠드를 권장해요.</small></div></li><li><span>2</span><div><strong>손님이 카메라로 스캔해요</strong><small>별도 앱과 회원가입이 필요 없어요.</small></div></li><li><span>3</span><div><strong>질문에 3초만 답해주세요</strong><small>답변이 쌓일수록 질문은 줄어들어요.</small></div></li></ul><a className="button primary" href="/api/stores/seoul-table/qr" download="eatsafe-qr.svg">QR 코드 다운로드</a></div></section>}
        </main>
      </div>
    </div>
  );
}
