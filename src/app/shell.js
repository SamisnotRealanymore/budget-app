// The fixed frame of the app. The budget screens draw into these parts; from bottom to top they are
// #main, #side, #ov (full-screen pages), #layer (sheets), #ask (are you sure?) and #acctmodal.
export const SHELL = `<div id="shell">
<header class="bar gut"><div class="trialbar" id="trialbar" hidden><span><b>Sample budget.</b> Nothing here is saved.</span><button class="btn sm primary" data-a="join">Sign up</button></div><div class="wrap">
  <div class="hleft"><button class="iconbtn menubtn" data-a="drawer" aria-label="Menu"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><button class="navbtn" data-a="back" id="hback" aria-label="Back" title="Back (Ctrl+[)" disabled><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button><button class="navbtn" data-a="fwd" id="hfwd" aria-label="Forward" title="Forward (Ctrl+])" disabled><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button></div>
  <div class="mpicker"><button class="mstep" data-a="mstep" data-d="-1" aria-label="Previous month"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button><button class="mlabel" data-a="mpick" id="mlabel" aria-label="Choose a month"><b>Budget</b><small>Loading…</small></button><button class="mstep" data-a="mstep" data-d="1" aria-label="Next month"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button></div>
  <div class="hright"><button class="todaybtn" id="todaybtn" data-a="gomonth" data-m="" hidden>Today</button><button class="iconbtn" data-a="find" aria-label="Search (Ctrl+K)" title="Search (Ctrl+K)"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/></svg></button></div>
</div></header>
<main class="gut"><div class="wrap" id="main"><div class="boot" aria-label="Loading"><div></div><div></div><div></div></div></div></main>
<nav class="tabs gut" aria-label="Sections"><div class="wrap" id="nav"></div></nav>
</div>
<div class="sidehot" aria-hidden="true"></div>
<aside class="side" id="side" aria-label="Menu"></aside>
<div class="sidescrim" data-a="sideclose"></div>
<div id="ov"></div>
<div id="layer"></div>
<div id="ask"></div>
<div id="toasts" role="status"></div>
<div id="toasterrors" role="alert"></div>
<div id="acctmodal"></div>`;
