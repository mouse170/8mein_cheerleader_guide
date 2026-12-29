(() => {
  const DATA = window.CHEER_DATA;
  if (!DATA) return;

  const teamsById = new Map(DATA.teams.map((t) => [t.id, t]));
  const byNo = new Map(DATA.candidates.map((c) => [c.no, c]));

  const state = {
    teamId: "all",
    quickFilter: "all",
    query: "",
    sort: "no",
    tag: "all",
    ranking: DATA.rankingSnapshot || { updatedAt: "", top: [] },
    rankingMap: new Map(),
    activeList: [],
    activeIndex: -1,
  };

  function syncRankingMap() {
    state.rankingMap.clear();
    (state.ranking.top || []).forEach((item) => {
      state.rankingMap.set(item.no, item);
    });
  }
  syncRankingMap();

  function focusPosition(c) {
    const [fx, fy] = Array.isArray(c.focus) ? c.focus : [0.5, 0.24];
    return `${Math.round(fx * 100)}% ${Math.round(fy * 100)}%`;
  }

  function formatBirth(c) {
    if (!c.birthYear) return "未公開";
    return `${c.birthYear} 年（${2026 - c.birthYear} 歲）`;
  }

  function formatHeight(c) {
    return c.heightCm ? `${c.heightCm} cm` : "未公開";
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function candidateTags(c) {
    const tags = [];
    if (c.hasTaiwan) tags.push("具台灣應援經歷");
    if (c.instagramFollowers >= 100000) tags.push("IG 粉絲 10 萬以上");
    else if (c.instagramFollowers >= 50000) tags.push("IG 粉絲 5 萬以上");
    const leagues = new Set((c.history || []).map((h) => (h.match(/（([^）]+)）/) || [])[1]).filter(Boolean));
    if (leagues.size >= 2) tags.push("跨聯盟應援經歷");
    (c.history || []).forEach((h) => tags.push(`曾應援 ${h.replace(/（[^）]+）$/, "")}`));
    tags.push(`同經紀公司 ${c.agency}`);
    if (c.birthYear) tags.push(`${c.birthYear} 年生`);
    return [...new Set(tags)];
  }
  const tagCounts = new Map();
  DATA.candidates.forEach((c) => candidateTags(c).forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1)));
  const commonTags = [...tagCounts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-TW"));

  // DOM refs
  const els = {
    twCountStat: document.getElementById("twCountStat"),
    rankingStatus: document.getElementById("rankingStatus"),
    refreshRankingBtn: document.getElementById("refreshRankingBtn"),
    podiumGrid: document.getElementById("podiumGrid"),
    runnerUpList: document.getElementById("runnerUpList"),
    teamTabs: document.getElementById("teamTabs"),
    searchInput: document.getElementById("searchInput"),
    sortSelect: document.getElementById("sortSelect"),
    tagSelect: document.getElementById("tagSelect"),
    tagCloud: document.getElementById("tagCloud"),
    clearTagBtn: document.getElementById("clearTagBtn"),
    teamBanner: document.getElementById("teamBanner"),
    candidateGrid: document.getElementById("candidateGrid"),
    resultCount: document.getElementById("resultCount"),
    emptyState: document.getElementById("emptyState"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),
    dialog: document.getElementById("detailDialog"),
    dlgShell: document.getElementById("dlgShell"),
    dlgBadge: document.getElementById("dlgBadge"),
    dlgMainImg: document.getElementById("dlgMainImg"),
    dlgThumbs: document.getElementById("dlgThumbs"),
    dlgTeamLabel: document.getElementById("dlgTeamLabel"),
    dlgName: document.getElementById("dlgName"),
    dlgKrName: document.getElementById("dlgKrName"),
    dlgRankTag: document.getElementById("dlgRankTag"),
    dlgBio: document.getElementById("dlgBio"),
    dlgBirth: document.getElementById("dlgBirth"),
    dlgHeight: document.getElementById("dlgHeight"),
    dlgAgency: document.getElementById("dlgAgency"),
    dlgTeam: document.getElementById("dlgTeam"),
    dlgHistory: document.getElementById("dlgHistory"),
    dlgTags: document.getElementById("dlgTags"),
    dlgIgLink: document.getElementById("dlgIgLink"),
    dlgIgNote: document.getElementById("dlgIgNote"),
    dlgVideoLink: document.getElementById("dlgVideoLink"),
    dlgPrevBtn: document.getElementById("dlgPrevBtn"),
    dlgNextBtn: document.getElementById("dlgNextBtn"),
    dlgCloseBtn: document.getElementById("dlgCloseBtn"),
  };

  function renderTagCloud() {
    if (!els.tagCloud) return;
    const topTags = commonTags.slice(0, 18);
    if (!topTags.length) return;
    const maxCount = topTags[0][1];
    const minCount = topTags[topTags.length - 1][1];
    const span = Math.max(1, maxCount - minCount);

    els.tagCloud.innerHTML = topTags
      .map(([tag, count]) => {
        const ratio = (count - minCount) / span;
        const tier = ratio >= 0.72 ? 4 : ratio >= 0.44 ? 3 : ratio >= 0.2 ? 2 : 1;
        const active = state.tag === tag;
        return `<button type="button" class="cloud-tag tier-${tier}" data-cloud-tag="${escapeHtml(tag)}" aria-pressed="${active}"><span>${escapeHtml(tag)}</span><span class="cloud-count">${count}</span></button>`;
      })
      .join("");

    if (els.clearTagBtn) {
      els.clearTagBtn.hidden = state.tag === "all";
    }
  }

  function applyTagFilter(tag, scrollToRoster = false) {
    state.tag = tag;
    if (els.tagSelect) els.tagSelect.value = tag;
    renderTagCloud();
    renderCandidates();
    if (scrollToRoster) {
      const rosterEl = document.getElementById("roster");
      if (rosterEl) rosterEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function initStats() {
    if (els.tagSelect) {
      els.tagSelect.innerHTML = `<option value="all">全部共通點</option>` + commonTags.map(([t, n]) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}（${n} 位）</option>`).join("");
    }
    renderTagCloud();
    const twCount = DATA.candidates.filter((c) => c.hasTaiwan).length;
    if (els.twCountStat) {
      els.twCountStat.textContent = `含 ${twCount} 位具台灣聯賽應援資歷`;
    }
  }

  // Ranking rendering & live fetch
  function renderRanking() {
    const top = state.ranking.top || [];
    const updated = state.ranking.updatedAt || "快照";
    els.rankingStatus.textContent = `更新時間：${updated}（韓國時間）`;

    const podiumOrder = [top[0], top[1], top[2]].filter(Boolean);
    const labelMap = { 1: "第 1 名", 2: "第 2 名", 3: "第 3 名" };

    els.podiumGrid.innerHTML = podiumOrder
      .map((item) => {
        const c = byNo.get(item.no);
        if (!c) return "";
        return `
          <button type="button" class="podium-card rank-${item.rank}" data-open-no="${c.no}">
            <img class="podium-avatar" src="${escapeHtml(c.photo)}" alt="${escapeHtml(c.name)}" style="object-position:${focusPosition(c)}" loading="lazy" />
            <span class="podium-info">
              <span class="podium-rank">${labelMap[item.rank] || `第 ${item.rank} 名`}</span>
              <span class="podium-name">${escapeHtml(c.name)} · ${escapeHtml(c.krName)}</span>
              <span class="podium-team">${escapeHtml(c.teamName)} · ${c.noNum} 號</span>
            </span>
            <span class="podium-share">${Number(item.share).toFixed(1)}%</span>
          </button>
        `;
      })
      .join("");

    els.runnerUpList.innerHTML = top
      .slice(3, 10)
      .map((item) => {
        const c = byNo.get(item.no);
        if (!c) return "";
        return `
          <button type="button" class="runner-item" data-open-no="${c.no}">
            <span class="runner-rank">${item.rank}</span>
            <img class="runner-avatar" src="${escapeHtml(c.photo)}" alt="${escapeHtml(c.name)}" style="object-position:${focusPosition(c)}" loading="lazy" />
            <span class="runner-meta">
              <strong>${escapeHtml(c.name)} <span style="font-weight:500;color:var(--ink-muted)">${escapeHtml(c.krName)}</span></strong>
              <small>${escapeHtml(c.teamName)} · ${c.noNum} 號</small>
            </span>
            <span class="runner-share">${Number(item.share).toFixed(1)}%</span>
          </button>
        `;
      })
      .join("");

    els.podiumGrid.querySelectorAll("[data-open-no]").forEach((btn) => {
      btn.addEventListener("click", () => openDialogByNo(btn.dataset.openNo));
    });
    els.runnerUpList.querySelectorAll("[data-open-no]").forEach((btn) => {
      btn.addEventListener("click", () => openDialogByNo(btn.dataset.openNo));
    });

    renderHeroSpotlight();
  }

  function renderHeroSpotlight() {
    const stage = document.getElementById("heroStage");
    if (!stage) return;
    const top = (state.ranking.top || []).slice(0, 3);
    stage.innerHTML = top
      .map((item, idx) => {
        const c = byNo.get(item.no);
        if (!c) return "";
        const isLead = idx === 0;
        return `
          <button type="button" class="stage-card ${isLead ? "is-lead" : ""}" data-open-no="${c.no}" aria-label="查看第 ${item.rank} 名 ${escapeHtml(c.name)}">
            <span class="stage-photo">
              <img src="${escapeHtml(c.photo)}" alt="${escapeHtml(c.name)}" style="object-position:${focusPosition(c)}" ${isLead ? 'fetchpriority="high"' : ""} />
            </span>
            <span class="stage-caption">
              <strong>第 ${item.rank} 名 · ${escapeHtml(c.name)}</strong>
              <span>${Number(item.share).toFixed(1)}%</span>
            </span>
          </button>
        `;
      })
      .join("");
    stage.querySelectorAll("[data-open-no]").forEach((btn) => {
      btn.addEventListener("click", () => openDialogByNo(btn.dataset.openNo));
    });
  }

  async function fetchLiveRanking(manual = false) {
    if (manual) {
      els.refreshRankingBtn.disabled = true;
      els.rankingStatus.textContent = "同步最新排名中...";
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${DATA.meta.apiUrl}?action=ranking`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json && json.ok && Array.isArray(json.top) && json.top.length > 0) {
        state.ranking = {
          updatedAt: json.updatedAt || state.ranking.updatedAt,
          top: json.top,
        };
        syncRankingMap();
        renderRanking();
        renderCandidates();
      }
    } catch {
      els.rankingStatus.textContent = `快照時間：${state.ranking.updatedAt}（離線回退）`;
    } finally {
      if (manual) {
        els.refreshRankingBtn.disabled = false;
      }
    }
  }

  // Team tabs
  function renderTeamTabs() {
    const allTab = `
      <button type="button" class="team-tab" role="tab" data-team="all" aria-selected="${state.teamId === "all"}">
        全部球團（${DATA.candidates.length}）
      </button>
    `;
    const teamTabs = DATA.teams
      .map((t) => {
        const active = state.teamId === t.id;
        return `
          <button type="button" class="team-tab" role="tab" data-team="${t.id}" aria-selected="${active}" style="--tab-color:${t.color}">
            <span class="team-dot" aria-hidden="true"></span>
            ${escapeHtml(t.name)}
          </button>
        `;
      })
      .join("");
    els.teamTabs.innerHTML = allTab + teamTabs;
    els.teamTabs.querySelectorAll(".team-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.teamId = btn.dataset.team;
        renderTeamTabs();
        renderTeamBanner();
        renderCandidates();
      });
    });
  }

  function renderTeamBanner() {
    if (state.teamId === "all") {
      els.teamBanner.hidden = true;
      return;
    }
    const team = teamsById.get(state.teamId);
    if (!team) {
      els.teamBanner.hidden = true;
      return;
    }
    els.teamBanner.hidden = false;
    els.teamBanner.style.setProperty("--banner-color", team.color);
    els.teamBanner.innerHTML = `
      <div>
        <h3>${escapeHtml(team.name)} <span style="font-weight:500;color:var(--ink-muted);font-size:0.9rem">(${escapeHtml(team.enName)} · ${escapeHtml(team.krName)})</span></h3>
        <p>${escapeHtml(team.desc)}</p>
      </div>
      ${
        team.video
          ? `<a class="btn-secondary btn-sm" href="${escapeHtml(team.video)}" target="_blank" rel="noopener noreferrer">觀看球團應援影片</a>`
          : ""
      }
    `;
  }

  // Filtering & sorting
  function getFilteredCandidates() {
    const q = state.query.trim().toLowerCase();
    let list = DATA.candidates.filter((c) => {
      if (state.teamId !== "all" && c.teamId !== state.teamId) return false;
      if (state.quickFilter === "top10" && !state.rankingMap.has(c.no)) return false;
      if (state.quickFilter === "taiwan" && !c.hasTaiwan) return false;
      if (state.quickFilter === "hasIg" && !c.instagram) return false;
      if (state.tag !== "all" && !candidateTags(c).includes(state.tag)) return false;
      if (q) {
        const haystack = [
          c.no,
          c.name,
          c.krName,
          c.teamName,
          c.agency,
          c.agencyKr,
          ...(c.history || []),
          ...(c.historyKr || []),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list = [...list];
    switch (state.sort) {
      case "rank":
        list.sort((a, b) => {
          const ra = state.rankingMap.get(a.no)?.rank ?? 999;
          const rb = state.rankingMap.get(b.no)?.rank ?? 999;
          return ra !== rb ? ra - rb : a.noNum - b.noNum;
        });
        break;
      case "birthDesc":
        list.sort((a, b) => (b.birthYear ?? 0) - (a.birthYear ?? 0) || a.noNum - b.noNum);
        break;
      case "birthAsc":
        list.sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.noNum - b.noNum);
        break;
      case "igFollowersDesc":
        list.sort((a, b) => (b.instagramFollowers ?? -1) - (a.instagramFollowers ?? -1) || a.noNum - b.noNum);
        break;
      case "heightDesc":
        list.sort((a, b) => (b.heightCm ?? 0) - (a.heightCm ?? 0) || a.noNum - b.noNum);
        break;
      default:
        list.sort((a, b) => a.noNum - b.noNum);
    }
    return list;
  }

  function renderCandidates() {
    const list = getFilteredCandidates();
    state.activeList = list;
    els.resultCount.textContent = `顯示 ${list.length} / ${DATA.candidates.length} 位`;

    if (list.length === 0) {
      els.candidateGrid.innerHTML = "";
      els.emptyState.hidden = false;
      return;
    }

    els.emptyState.hidden = true;
    els.candidateGrid.innerHTML = list
      .map((c) => {
        const rk = state.rankingMap.get(c.no);
        const igAction = c.instagram
          ? `<a class="btn-pick btn-card-ig" href="${escapeHtml(c.instagram)}" target="_blank" rel="noopener noreferrer" aria-label="前往 ${escapeHtml(c.name)} 的 Instagram">IG</a>`
          : `<span class="btn-pick is-disabled" aria-disabled="true">無 IG</span>`;
        return `
          <article class="card" style="--team-color:${c.teamColor}">
            <button type="button" class="card-media" data-open-no="${c.no}" aria-label="查看 ${escapeHtml(c.name)} 詳細資料">
              <img src="${escapeHtml(c.photo)}" alt="${escapeHtml(c.name)}（${escapeHtml(c.krName)}）" style="object-position:${focusPosition(c)}" loading="lazy" />
              <span class="card-badges">
                <span class="badge-no">${c.noNum} 號</span>
                ${rk ? `<span class="badge-rank">第 ${rk.rank} 名 · ${Number(rk.share).toFixed(1)}%</span>` : ""}
              </span>
              ${c.hasTaiwan ? `<span class="card-tw-tag">旅台經歷</span>` : ""}
            </button>
            <div class="card-head">
              <h3 class="card-name">${escapeHtml(c.name)}</h3>
              <span class="card-kr">${escapeHtml(c.krName)}</span>
            </div>
            <div class="card-body">
              <span class="card-team-pill">${escapeHtml(c.teamName)}</span>
              <span class="card-followers">${c.instagramFollowers != null ? `IG ${Number(c.instagramFollowers).toLocaleString("zh-TW")}` : "IG 粉絲未公開"}</span>
              <span class="card-meta">${escapeHtml(c.birthYear ? `${c.birthYear} 年生` : "生年未公開")} · ${escapeHtml(formatHeight(c))}</span>
            </div>
            <div class="card-actions">
              <button type="button" class="btn-detail" data-open-no="${c.no}">完整介紹</button>
              ${igAction}
            </div>
          </article>
        `;
      })
      .join("");

    els.candidateGrid.querySelectorAll("[data-open-no]").forEach((btn) => {
      btn.addEventListener("click", () => openDialogByNo(btn.dataset.openNo));
    });
  }

  // Native <dialog> modal

  function openDialogByNo(no) {
    const idxInActive = state.activeList.findIndex((c) => c.no === no);
    if (idxInActive !== -1) {
      state.activeIndex = idxInActive;
    } else {
      state.activeList = DATA.candidates;
      state.activeIndex = state.activeList.findIndex((c) => c.no === no);
    }
    const c = byNo.get(no);
    if (!c) return;

    els.dlgBadge.textContent = `${c.noNum} 號`;
    els.dlgTeamLabel.textContent = `${c.teamName}（${teamsById.get(c.teamId)?.enName || ""}）`;
    els.dlgTeamLabel.style.color = c.teamColor;
    els.dlgName.textContent = c.name;
    els.dlgKrName.textContent = c.krName;

    const rk = state.rankingMap.get(c.no);
    if (rk) {
      els.dlgRankTag.hidden = false;
      els.dlgRankTag.innerHTML = `即時第 ${rk.rank} 名<br />${Number(rk.share).toFixed(1)}%`;
    } else {
      els.dlgRankTag.hidden = true;
    }

    els.dlgBio.textContent = c.bio;
    els.dlgBirth.textContent = formatBirth(c);
    els.dlgHeight.textContent = formatHeight(c);
    els.dlgAgency.textContent = `${c.agency}${c.agencyKr && c.agencyKr !== c.agency ? `（${c.agencyKr}）` : ""}`;
    els.dlgTeam.textContent = `${c.teamName}（${teamsById.get(c.teamId)?.krName || ""}）`;

    els.dlgHistory.innerHTML =
      c.history && c.history.length > 0
        ? c.history
            .map(
              (h) =>
                `<span class="history-tag ${h.includes("（台灣）") ? "is-tw" : ""}">${escapeHtml(h)}</span>`
            )
            .join("")
        : `<span class="history-tag">暫無其他公開歷屆紀錄</span>`;

    if (els.dlgTags) {
      const cTags = candidateTags(c)
        .filter((t) => (tagCounts.get(t) || 0) >= 2)
        .sort((a, b) => (tagCounts.get(b) || 0) - (tagCounts.get(a) || 0));
      els.dlgTags.innerHTML = cTags.length
        ? cTags
            .map((t) => {
              const cnt = tagCounts.get(t) || 0;
              const active = state.tag === t;
              return `<button type="button" class="dlg-tag-btn" data-dlg-tag="${escapeHtml(t)}" aria-pressed="${active}"><span>${escapeHtml(t)}</span><span class="dlg-tag-count">${cnt}</span></button>`;
            })
            .join("")
        : `<span class="history-tag">暫無共通點標籤</span>`;
    }

    if (c.instagram && c.instagramHandle) {
      const followersText = c.instagramFollowers != null ? Number(c.instagramFollowers).toLocaleString("zh-TW") : "";
      els.dlgIgLink.hidden = false;
      els.dlgIgLink.href = c.instagram;
      els.dlgIgLink.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg><span class="ig-handle">@${escapeHtml(c.instagramHandle)}</span>${followersText ? `<span class="ig-count">${followersText} 粉絲</span>` : ""}`;
      els.dlgIgNote.hidden = false;
      els.dlgIgNote.textContent = followersText ? `IG 粉絲 ${followersText} 人（${c.instagramFollowersUpdatedAt} 查得）· 來源：${c.instagramSource}` : `IG 粉絲數暫無法取得 · 來源：${c.instagramSource}`;
    } else {
      els.dlgIgLink.hidden = true;
      els.dlgIgNote.hidden = false;
      els.dlgIgNote.textContent = "目前尚未自公開維基百科取得已查證的官方 Instagram 帳號連結，為避免誤連假帳號暫不列入。";
    }

    if (c.teamVideo) {
      els.dlgVideoLink.hidden = false;
      els.dlgVideoLink.href = c.teamVideo;
    } else {
      els.dlgVideoLink.hidden = true;
    }

    // Build photo gallery
    const photos = [{ url: c.photo, label: "官方主照", pos: focusPosition(c) }];
    if (c.hasSecondPhoto && c.photoAlt && c.photoAlt !== c.photo) {
      photos.push({ url: c.photoAlt, label: "投票卡照", pos: "50% 25%" });
    }
    (c.gallery || []).forEach((url, i) => {
      photos.push({ url, label: `活動照 ${i + 1}`, pos: "50% 20%" });
    });

    const setMainPhoto = (p) => {
      els.dlgMainImg.src = p.url;
      els.dlgMainImg.alt = `${c.name} - ${p.label}`;
      els.dlgMainImg.style.objectPosition = p.pos;
    };
    setMainPhoto(photos[0]);

    els.dlgThumbs.innerHTML =
      photos.length > 1
        ? photos
            .map(
              (p, i) => `
              <button type="button" class="dlg-thumb" data-photo-idx="${i}" aria-pressed="${i === 0}" aria-label="${escapeHtml(p.label)}">
                <img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.label)}" loading="lazy" />
              </button>
            `
            )
            .join("")
        : "";

    els.dlgThumbs.querySelectorAll(".dlg-thumb").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.photoIdx);
        setMainPhoto(photos[i]);
        els.dlgThumbs.querySelectorAll(".dlg-thumb").forEach((b, bi) => {
          b.setAttribute("aria-pressed", String(bi === i));
        });
      });
    });

    if (!els.dialog.open) {
      els.dialog.showModal();
    }
  }

  function stepDialog(delta) {
    if (!state.activeList.length || state.activeIndex < 0) return;
    const nextIdx = (state.activeIndex + delta + state.activeList.length) % state.activeList.length;
    openDialogByNo(state.activeList[nextIdx].no);
    if (els.dlgShell) {
      els.dlgShell.classList.remove("slide-next", "slide-prev");
      void els.dlgShell.offsetWidth;
      els.dlgShell.classList.add(delta > 0 ? "slide-next" : "slide-prev");
    }
    els.dialog.scrollTop = 0;
  }

  // Wire global controls
  document.querySelectorAll(".chip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.quickFilter = btn.dataset.filter;
      document.querySelectorAll(".chip-btn").forEach((b) => {
        b.setAttribute("aria-pressed", String(b === btn));
      });
      renderCandidates();
    });
  });

  els.searchInput.addEventListener("input", (e) => {
    state.query = e.target.value;
    renderCandidates();
  });

  if (els.tagCloud) {
    els.tagCloud.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cloud-tag]");
      if (!btn) return;
      const tag = btn.dataset.cloudTag;
      applyTagFilter(state.tag === tag ? "all" : tag, false);
    });
  }
  if (els.clearTagBtn) {
    els.clearTagBtn.addEventListener("click", () => applyTagFilter("all", false));
  }
  if (els.dlgTags) {
    els.dlgTags.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-dlg-tag]");
      if (!btn) return;
      const tag = btn.dataset.dlgTag;
      els.dialog.close();
      applyTagFilter(tag, true);
    });
  }
  if (els.tagSelect) els.tagSelect.addEventListener("change", (e) => applyTagFilter(e.target.value, false));
  els.sortSelect.addEventListener("change", (e) => {
    state.sort = e.target.value;
    renderCandidates();
  });

  els.resetFiltersBtn.addEventListener("click", () => {
    state.teamId = "all";
    state.quickFilter = "all";
    state.query = "";
    state.sort = "no";
    state.tag = "all";
    if (els.tagSelect) els.tagSelect.value = "all";
    els.searchInput.value = "";
    els.sortSelect.value = "no";
    document.querySelectorAll(".chip-btn").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.filter === "all"));
    });
    renderTagCloud();
    renderTeamTabs();
    renderTeamBanner();
    renderCandidates();
  });

  els.refreshRankingBtn.addEventListener("click", () => fetchLiveRanking(true));

  els.dlgPrevBtn.addEventListener("click", () => stepDialog(-1));
  els.dlgNextBtn.addEventListener("click", () => stepDialog(1));
  els.dlgCloseBtn.addEventListener("click", () => els.dialog.close());

  // Light dismiss on backdrop click
  els.dialog.addEventListener("click", (e) => {
    if (e.target === els.dialog) {
      els.dialog.close();
    }
  });

  // Keyboard navigation inside dialog
  els.dialog.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepDialog(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepDialog(1);
    }
  });

  // Swipe / drag navigation inside dialog (left = next, right = previous)
  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeActive = false;
  let swipePointerId = null;
  els.dialog.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) return;
    if (e.target.closest(".dlg-thumbs, a, button, input, select")) {
      swipeActive = false;
      return;
    }
    swipeActive = true;
    swipePointerId = e.pointerId;
    swipeStartX = e.clientX;
    swipeStartY = e.clientY;
  });
  els.dialog.addEventListener("pointerup", (e) => {
    if (!swipeActive || e.pointerId !== swipePointerId) return;
    swipeActive = false;
    swipePointerId = null;
    const dx = e.clientX - swipeStartX;
    const dy = e.clientY - swipeStartY;
    if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      stepDialog(dx < 0 ? 1 : -1);
    }
  });
  els.dialog.addEventListener("pointercancel", () => {
    swipeActive = false;
    swipePointerId = null;
  });

  function initMotion() {
    const items = Array.from(document.querySelectorAll(".reveal"));
    if (!items.length) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-in"));
      return;
    }
    items.forEach((el, idx) => {
      el.style.setProperty("--delay", `${(idx % 4) * 65}ms`);
      el.classList.add("is-ready");
    });
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -24px 0px" }
    );
    items.forEach((el) => io.observe(el));
  }

  // Init
  initStats();
  renderRanking();
  renderTeamTabs();
  renderTeamBanner();
  renderCandidates();
  initMotion();
  fetchLiveRanking(false);
})();
